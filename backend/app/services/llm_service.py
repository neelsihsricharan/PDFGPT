import json
import time
from groq import Groq
from app.config import get_settings

NOT_FOUND_RESPONSE = "Sorry, this information was not found in your uploaded workshop notes."


class LLMService:
    def __init__(self):
        settings = get_settings()
        self.model = settings.groq_model
        self.client = Groq(api_key=settings.groq_api_key) if settings.groq_api_key else None

    def _resolve_active_model(self) -> str | None:
        if not self.client:
            return None
        try:
            models = [m.id for m in self.client.models.list().data]
            for candidate in (
                "llama-3.3-70b-versatile",
                "meta-llama/llama-4-maverick-17b-128e-instruct",
                "meta-llama/llama-4-scout-17b-16e-instruct",
                "llama-3.1-8b-instant",
            ):
                if candidate in models:
                    return candidate
            for mid in models:
                low = mid.lower()
                if "llama" in low and "guard" not in low and "whisper" not in low:
                    return mid
        except Exception:
            return None
        return None

    def _chat(self, system: str, user: str, temperature: float = 0.2) -> str:
        if not self.client:
            raise RuntimeError("GROQ_API_KEY is not configured.")
        last_err: Exception | None = None
        tried_fallback = False
        for attempt in range(1, 4):
            try:
                resp = self.client.chat.completions.create(
                    model=self.model,
                    temperature=temperature,
                    messages=[
                        {"role": "system", "content": system},
                        {"role": "user", "content": user},
                    ],
                )
                content = (resp.choices[0].message.content or "").strip()
                if not content:
                    raise RuntimeError("Empty response from Groq")
                return content
            except Exception as exc:
                last_err = exc
                if not tried_fallback and "model_not_found" in str(exc):
                    tried_fallback = True
                    alt = self._resolve_active_model()
                    if alt and alt != self.model:
                        self.model = alt
                        continue
                if attempt < 3:
                    time.sleep(0.4 * attempt)
        raise RuntimeError(f"Groq inference failed: {last_err}")

    def answer_question(self, question: str, chunks: list[dict], recent_history: list[dict]) -> str:
        if not chunks:
            return NOT_FOUND_RESPONSE
        context = "\n\n---\n\n".join(
            f"[Source {i+1}] File: {c['filename']} | Page {c['page_number']}\n{c['chunk_text']}"
            for i, c in enumerate(chunks)
        )
        history = "\n".join(
            f"{'Student' if m['role'] == 'user' else 'Assistant'}: {m['content']}"
            for m in recent_history[-6:]
        ) or "None"
        system = (
            "You are an academic study partner. Answer ONLY using facts present in the retrieved "
            "workshop notes. Cite filenames and page numbers. If unavailable, reply exactly: "
            f'"{NOT_FOUND_RESPONSE}"'
        )
        prompt = f"Recent conversation:\n{history}\n\nRetrieved excerpts:\n{context}\n\nQuestion: {question}"
        return self._chat(system, prompt)

    def generate_flashcards_json(self, chunks: list[dict], count: int) -> list[dict]:
        context = "\n\n".join(f"[{c['filename']} p.{c['page_number']}] {c['chunk_text']}" for c in chunks)
        raw = self._chat(
            'Return ONLY a JSON array of objects with "topic", "question", and "answer".',
            f"Generate {count} flashcards strictly from:\n{context}",
        )
        data = json.loads(raw)
        if not isinstance(data, list):
            raise ValueError("Invalid flashcard JSON")
        return data[:count]

    def generate_quiz_json(self, chunks: list[dict], count: int, topic_hint: str | None = None) -> list[dict]:
        context = "\n\n".join(f"[{c['filename']} p.{c['page_number']}] {c['chunk_text']}" for c in chunks)
        raw = self._chat(
            'Return ONLY a JSON array of MCQ objects with "topic", "question", "options" (4 strings), "correctIndex" (0-3), "explanation", "sourceRef".',
            f"Generate {count} MCQs{' on ' + topic_hint if topic_hint else ''} from:\n{context}",
        )
        data = json.loads(raw)
        if not isinstance(data, list):
            raise ValueError("Invalid quiz JSON")
        return data[:count]
