import io
import re
from dataclasses import dataclass
from pypdf import PdfReader


@dataclass
class ExtractedPage:
    page_number: int
    text: str


@dataclass
class TextChunk:
    chunk_index: int
    page_number: int
    chunk_text: str
    token_count: int


def clean_text(raw: str) -> str:
    cleaned = raw.replace("\x00", "")
    cleaned = re.sub(r"[ \t]+", " ", cleaned)
    cleaned = re.sub(r"\n{3,}", "\n\n", cleaned)
    return cleaned.strip()


def extract_pdf_pages(file_bytes: bytes) -> list[ExtractedPage]:
    if not file_bytes or not file_bytes[:5].startswith(b"%PDF-"):
        raise ValueError("Invalid PDF file signature.")

    reader = PdfReader(io.BytesIO(file_bytes))
    pages: list[ExtractedPage] = []
    for idx, page in enumerate(reader.pages, start=1):
        text = clean_text(page.extract_text() or "")
        if text:
            pages.append(ExtractedPage(page_number=idx, text=text))

    if not pages:
        raise ValueError("Uploaded PDF contains no extractable text.")
    return pages


def chunk_pages(
    pages: list[ExtractedPage],
    target_tokens: int = 500,
    overlap_tokens: int = 80,
) -> list[TextChunk]:
    chunks: list[TextChunk] = []
    target_words = max(80, int(target_tokens / 1.25))
    overlap_words = max(15, int(overlap_tokens / 1.25))
    step_words = max(30, target_words - overlap_words)
    global_index = 0

    for page in pages:
        words = page.text.split()
        if not words:
            continue
        if len(words) <= target_words:
            text = " ".join(words)
            chunks.append(
                TextChunk(
                    chunk_index=global_index,
                    page_number=page.page_number,
                    chunk_text=text,
                    token_count=max(1, int(len(words) * 1.25)),
                )
            )
            global_index += 1
            continue

        for start in range(0, len(words), step_words):
            slice_words = words[start : start + target_words]
            if not slice_words:
                break
            text = " ".join(slice_words)
            chunks.append(
                TextChunk(
                    chunk_index=global_index,
                    page_number=page.page_number,
                    chunk_text=text,
                    token_count=max(1, int(len(slice_words) * 1.25)),
                )
            )
            global_index += 1
            if start + target_words >= len(words):
                break

    return chunks
