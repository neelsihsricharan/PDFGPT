import { GoogleGenAI } from '@google/genai';
import type { IndexedChunkMatch } from './embeddings.ts';

export const NOT_FOUND_RESPONSE =
  'Sorry, this information was not found in your uploaded workshop notes.';

export interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface GeneratedFlashcard {
  topic: string;
  question: string;
  answer: string;
}

export interface GeneratedQuizQuestion {
  topic: string;
  question: string;
  options: [string, string, string, string];
  correctIndex: number;
  explanation: string;
  sourceRef: string;
}

export interface MindMapChildNode {
  label: string;
  detail: string;
}

export interface MindMapBranch {
  label: string;
  summary: string;
  sourceRef: string;
  children: MindMapChildNode[];
}

export interface GeneratedMindMap {
  centralTopic: string;
  branches: MindMapBranch[];
}

export interface LLMClient {
  answerQuestion(params: {
    question: string;
    chunks: IndexedChunkMatch[];
    recentHistory: ChatTurn[];
  }): Promise<string>;
  contextualizeFollowUp(params: {
    question: string;
    recentHistory: ChatTurn[];
  }): Promise<string>;
  summarizeDocument(params: { filename: string; text: string }): Promise<string>;
  generateFlashcards(params: {
    chunks: IndexedChunkMatch[];
    count: number;
  }): Promise<GeneratedFlashcard[]>;
  generateQuiz(params: {
    chunks: IndexedChunkMatch[];
    count: number;
    topicHint?: string;
  }): Promise<GeneratedQuizQuestion[]>;
  generateMindMap(params: {
    chunks: IndexedChunkMatch[];
    topicHint?: string;
  }): Promise<GeneratedMindMap>;
  explainIncorrectAnswer(params: {
    question: string;
    chosenOption: string;
    correctOption: string;
    chunks: IndexedChunkMatch[];
  }): Promise<string>;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function repairJsonText(input: string): string {
  const normalized = input
    .replace(/^\uFEFF/, '')
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2018\u2019]/g, "'");

  const startObj = normalized.indexOf('{');
  const startArr = normalized.indexOf('[');
  let start = -1;
  if (startObj !== -1 && startArr !== -1) {
    start = Math.min(startObj, startArr);
  } else {
    start = Math.max(startObj, startArr);
  }
  const sliced = start >= 0 ? normalized.slice(start) : normalized;

  let out = '';
  let inString = false;
  let escaped = false;
  const stack: Array<'{' | '['> = [];
  let lastStructural: '{' | '[' | ':' | ',' | 'VALUE' | null = null;

  const isSpace = (ch: string) => ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r';

  const nextNonSpace = (idx: number): { char: string; sawNewline: boolean; index: number } => {
    let sawNewline = false;
    for (let j = idx; j < sliced.length; j += 1) {
      const c = sliced[j];
      if (c === '\n' || c === '\r') {
        sawNewline = true;
        continue;
      }
      if (c === ' ' || c === '\t') continue;
      return { char: c, sawNewline, index: j };
    }
    return { char: '', sawNewline, index: sliced.length };
  };

  for (let i = 0; i < sliced.length; i += 1) {
    const ch = sliced[i];

    if (inString) {
      if (escaped) {
        if ('"\\/bfnrtu'.includes(ch)) {
          out += `\\${ch}`;
        } else {
          out += `\\\\${ch}`;
        }
        escaped = false;
        continue;
      }
      if (ch === '\\') {
        escaped = true;
        continue;
      }
      if (ch === '\n') {
        out += '\\n';
        continue;
      }
      if (ch === '\r') {
        continue;
      }
      if (ch === '\t') {
        out += '\\t';
        continue;
      }
      if (ch === '"') {
        const { char: nextCh, sawNewline, index: nextIdx } = nextNonSpace(i + 1);
        let isClosing =
          nextCh === '' ||
          nextCh === ':' ||
          nextCh === '}' ||
          nextCh === ']' ||
          (sawNewline && (nextCh === '"' || nextCh === '{' || nextCh === '['));

        if (!isClosing && nextCh === ',') {
          const afterComma = nextNonSpace(nextIdx + 1).char;
          isClosing =
            afterComma === '"' ||
            afterComma === '{' ||
            afterComma === '[' ||
            afterComma === '}' ||
            afterComma === ']' ||
            afterComma === '-' ||
            /[0-9tfn]/.test(afterComma);
        }

        if (isClosing) {
          out += '"';
          inString = false;
          lastStructural = 'VALUE';
        } else {
          out += '\\"';
        }
        continue;
      }
      out += ch;
      continue;
    }

    if (isSpace(ch)) {
      out += ch;
      continue;
    }

    // Strip JS comments outside strings
    if (ch === '/' && sliced[i + 1] === '/') {
      while (i < sliced.length && sliced[i] !== '\n') i += 1;
      continue;
    }
    if (ch === '/' && sliced[i + 1] === '*') {
      i += 2;
      while (i < sliced.length && !(sliced[i] === '*' && sliced[i + 1] === '/')) i += 1;
      i += 1;
      continue;
    }

    if (ch === '{' || ch === '[') {
      if (lastStructural === 'VALUE') {
        out += ',';
      }
      stack.push(ch);
      out += ch;
      lastStructural = ch;
      continue;
    }

    if (ch === '}' || ch === ']') {
      // Drop trailing comma before closing bracket/brace
      let k = out.length - 1;
      while (k >= 0 && isSpace(out[k])) k -= 1;
      if (k >= 0 && out[k] === ',') {
        out = out.slice(0, k) + out.slice(k + 1);
      }
      if (stack.length > 0) {
        stack.pop();
      }
      out += ch;
      lastStructural = 'VALUE';
      if (stack.length === 0) {
        break;
      }
      continue;
    }

    if (ch === ':') {
      out += ':';
      lastStructural = ':';
      continue;
    }

    if (ch === ',') {
      if (lastStructural === ',' || lastStructural === '{' || lastStructural === '[') {
        continue;
      }
      out += ',';
      lastStructural = ',';
      continue;
    }

    if (ch === '"') {
      if (lastStructural === 'VALUE') {
        out += ',';
      }
      out += '"';
      inString = true;
      continue;
    }

    // Numbers, booleans, null
    if (lastStructural === 'VALUE' && (ch === '-' || /[0-9tfn]/.test(ch))) {
      out += ',';
    }
    out += ch;
    if (/[0-9e]/.test(ch) || sliced.slice(i, i + 4) === 'true' || sliced.slice(i, i + 5) === 'false' || sliced.slice(i, i + 4) === 'null') {
      if (sliced.slice(i, i + 4) === 'true') {
        out += 'rue';
        i += 3;
      } else if (sliced.slice(i, i + 5) === 'false') {
        out += 'alse';
        i += 4;
      } else if (sliced.slice(i, i + 4) === 'null') {
        out += 'ull';
        i += 3;
      }
      lastStructural = 'VALUE';
    }
  }

  if (inString) {
    if (escaped) out += '\\';
    out += '"';
  }

  // Remove any dangling comma or colon with key? No, if truncated after ":", append null
  let tail = out.trimEnd();
  if (tail.endsWith(':')) {
    out = `${tail} null`;
  } else if (tail.endsWith(',')) {
    out = tail.slice(0, -1);
  }

  while (stack.length > 0) {
    const open = stack.pop();
    out += open === '{' ? '}' : ']';
  }

  return out;
}

export function extractJsonPayload(raw: string): unknown {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = (fenced ? fenced[1] : trimmed).trim();

  try {
    return JSON.parse(candidate);
  } catch {
    // Fallback 1: slice outermost array or object
    const startArr = candidate.indexOf('[');
    const endArr = candidate.lastIndexOf(']');
    const startObj = candidate.indexOf('{');
    const endObj = candidate.lastIndexOf('}');

    const preferObj =
      startObj !== -1 && (startArr === -1 || startObj < startArr);

    if (preferObj && endObj > startObj) {
      try {
        return JSON.parse(candidate.slice(startObj, endObj + 1));
      } catch {
        // continue to repair
      }
    } else if (startArr !== -1 && endArr > startArr) {
      try {
        return JSON.parse(candidate.slice(startArr, endArr + 1));
      } catch {
        // continue to repair
      }
    }

    // Fallback 2: state-aware JSON syntax repair (unescaped quotes, missing/trailing commas, truncation)
    const repaired = repairJsonText(candidate);
    try {
      return JSON.parse(repaired);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Invalid JSON format.';
      throw new Error(`Model response did not contain valid JSON (${msg}).`);
    }
  }
}

export function validateFlashcardsJson(raw: unknown): GeneratedFlashcard[] {
  if (!Array.isArray(raw)) {
    throw new Error('Flashcards payload must be an array.');
  }
  const valid: GeneratedFlashcard[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const question = typeof obj.question === 'string' ? obj.question.trim() : '';
    const answer = typeof obj.answer === 'string' ? obj.answer.trim() : '';
    const topic =
      typeof obj.topic === 'string' && obj.topic.trim().length > 0
        ? obj.topic.trim()
        : 'Workshop Notes';
    if (question.length > 0 && answer.length > 0) {
      valid.push({ topic, question, answer });
    }
  }
  if (valid.length === 0) {
    throw new Error('No valid flashcards found in model output.');
  }
  return valid;
}

export function validateQuizJson(raw: unknown): GeneratedQuizQuestion[] {
  if (!Array.isArray(raw)) {
    throw new Error('Quiz payload must be an array.');
  }
  const valid: GeneratedQuizQuestion[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const question = typeof obj.question === 'string' ? obj.question.trim() : '';
    const optionsRaw = Array.isArray(obj.options) ? obj.options : [];
    const options = optionsRaw
      .map((opt) => (typeof opt === 'string' ? opt.trim() : ''))
      .filter(Boolean);
    const correctIndex =
      typeof obj.correctIndex === 'number'
        ? Math.trunc(obj.correctIndex)
        : typeof obj.correct_index === 'number'
          ? Math.trunc(obj.correct_index)
          : -1;
    const topic =
      typeof obj.topic === 'string' && obj.topic.trim().length > 0
        ? obj.topic.trim()
        : 'Workshop Concepts';
    const explanation =
      typeof obj.explanation === 'string' && obj.explanation.trim().length > 0
        ? obj.explanation.trim()
        : 'Review the referenced workshop page for details.';
    const sourceRef =
      typeof obj.sourceRef === 'string' && obj.sourceRef.trim().length > 0
        ? obj.sourceRef.trim()
        : typeof obj.source_ref === 'string' && obj.source_ref.trim().length > 0
          ? obj.source_ref.trim()
          : 'Uploaded Workshop Notes';

    if (
      question.length > 0 &&
      options.length === 4 &&
      correctIndex >= 0 &&
      correctIndex <= 3
    ) {
      valid.push({
        topic,
        question,
        options: [options[0], options[1], options[2], options[3]],
        correctIndex,
        explanation,
        sourceRef,
      });
    }
  }
  if (valid.length === 0) {
    throw new Error('No valid 4-option questions found in model output.');
  }
  return valid;
}

export function validateMindMapJson(raw: unknown): GeneratedMindMap {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Mind map payload must be an object.');
  }
  const obj = raw as Record<string, unknown>;
  const centralTopic =
    typeof obj.centralTopic === 'string' && obj.centralTopic.trim().length > 0
      ? obj.centralTopic.trim()
      : typeof obj.central_topic === 'string' && obj.central_topic.trim().length > 0
        ? obj.central_topic.trim()
        : 'Study Overview';

  const rawBranches = Array.isArray(obj.branches) ? obj.branches : [];
  const branches: MindMapBranch[] = [];

  for (const item of rawBranches) {
    if (!item || typeof item !== 'object') continue;
    const b = item as Record<string, unknown>;
    const label = typeof b.label === 'string' ? b.label.trim() : '';
    if (!label) continue;
    const summary =
      typeof b.summary === 'string' && b.summary.trim().length > 0
        ? b.summary.trim()
        : `Key concepts related to ${label}.`;
    const sourceRef =
      typeof b.sourceRef === 'string' && b.sourceRef.trim().length > 0
        ? b.sourceRef.trim()
        : typeof b.source_ref === 'string' && b.source_ref.trim().length > 0
          ? b.source_ref.trim()
          : 'Uploaded Notes';

    const rawChildren = Array.isArray(b.children) ? b.children : [];
    const children: MindMapChildNode[] = [];
    for (const child of rawChildren) {
      if (!child || typeof child !== 'object') continue;
      const c = child as Record<string, unknown>;
      const cLabel = typeof c.label === 'string' ? c.label.trim() : '';
      const cDetail = typeof c.detail === 'string' ? c.detail.trim() : '';
      if (cLabel) {
        children.push({
          label: cLabel,
          detail: cDetail || cLabel,
        });
      }
    }

    branches.push({
      label,
      summary,
      sourceRef,
      children: children.slice(0, 4),
    });
  }

  if (branches.length === 0) {
    throw new Error('No valid mind map branches found in model output.');
  }

  return {
    centralTopic,
    branches: branches.slice(0, 6),
  };
}

export function formatChunksForPrompt(chunks: IndexedChunkMatch[]): string {
  return chunks
    .map(
      (chunk, idx) =>
        `[Source ${idx + 1}] File: "${chunk.filename}" | Page: ${chunk.pageNumber}\n${chunk.chunkText}`,
    )
    .join('\n\n---\n\n');
}

export class ProductionLLMService implements LLMClient {
  private readonly geminiClient: GoogleGenAI | null;
  private readonly groqApiKey: string | undefined;
  private groqModel: string;
  private modelResolved = false;

  constructor() {
    const rawGroq = process.env.GROQ_API_KEY?.trim().replace(/^["']|["']$/g, '');
    this.groqApiKey = rawGroq && rawGroq.length > 0 ? rawGroq : undefined;
    this.groqModel = process.env.GROQ_MODEL?.trim() || 'llama-3.3-70b-versatile';

    const rawGemini = process.env.GEMINI_API_KEY?.trim().replace(/^["']|["']$/g, '');
    this.geminiClient =
      rawGemini && rawGemini !== 'MY_GEMINI_API_KEY'
        ? new GoogleGenAI({
            apiKey: rawGemini,
            httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
          })
        : null;
  }

  private failedModels = new Set<string>();

  private async resolveActiveGroqModels(): Promise<string[]> {
    if (!this.groqApiKey) return [];
    try {
      const res = await fetch('https://api.groq.com/openai/v1/models', {
        headers: { Authorization: `Bearer ${this.groqApiKey}` },
      });
      if (!res.ok) return [];
      const body = (await res.json()) as { data?: Array<{ id: string; active?: boolean }> };
      const models = (body.data ?? [])
        .map((m) => m.id)
        .filter((rawId) => {
          const id = rawId.toLowerCase();
          return (
            !this.failedModels.has(rawId) &&
            !id.includes('whisper') &&
            !id.includes('orpheus') &&
            !id.includes('playai') &&
            !id.includes('guard') &&
            !id.includes('tts') &&
            !id.includes('safeguard') &&
            !id.includes('embed')
          );
        });

      const scoreModel = (rawId: string): number => {
        const id = rawId.toLowerCase();
        if (id === 'llama-3.3-70b-versatile') return 100;
        if (id.includes('llama-3.3')) return 95;
        if (id.includes('llama-4-maverick')) return 90;
        if (id.includes('llama-4-scout')) return 85;
        if (id.includes('llama-3.1-8b')) return 80;
        if (id.includes('llama')) return 75;
        if (id.includes('qwen')) return 70;
        if (id.includes('openai/gpt-oss')) return 65;
        if (id.includes('mixtral') || id.includes('gemma')) return 60;
        return 10;
      };

      return models.sort((a, b) => scoreModel(b) - scoreModel(a));
    } catch {
      return [];
    }
  }

  private async callModel(
    systemInstruction: string,
    userPrompt: string,
    expectJson = false,
  ): Promise<string> {
    if (this.groqApiKey) {
      return this.callGroqWithRetry(systemInstruction, userPrompt, expectJson);
    }
    if (this.geminiClient) {
      return this.callGeminiWithRetry(systemInstruction, userPrompt, expectJson);
    }
    throw new Error(
      'No LLM provider configured. Set GROQ_API_KEY or GEMINI_API_KEY in Settings > Secrets.',
    );
  }

  private async callGroqWithRetry(
    systemInstruction: string,
    userPrompt: string,
    expectJson: boolean,
  ): Promise<string> {
    const maxAttempts = 5;
    let lastError: unknown;

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      try {
        const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${this.groqApiKey}`,
          },
          body: JSON.stringify({
            model: this.groqModel,
            temperature: expectJson ? 0.2 : 0.3,
            messages: [
              { role: 'system', content: systemInstruction },
              { role: 'user', content: userPrompt },
            ],
          }),
        });

        if (response.status === 404 || response.status === 400) {
          const text = await response.text();
          const lower = text.toLowerCase();
          const isModelIssue =
            response.status === 404 ||
            lower.includes('model_terms_required') ||
            lower.includes('model_decommissioned') ||
            lower.includes('does not exist') ||
            lower.includes('not supported');
          if (isModelIssue) {
            this.failedModels.add(this.groqModel);
            const candidates = await this.resolveActiveGroqModels();
            const nextModel = candidates.find((m) => m !== this.groqModel);
            if (nextModel) {
              this.groqModel = nextModel;
              this.modelResolved = true;
              continue;
            }
          }
          throw new Error(`Groq API error (${response.status}): ${text}`);
        }

        if (response.status === 429 || response.status >= 500) {
          throw new Error(`Groq transient error (${response.status})`);
        }

        if (!response.ok) {
          const text = await response.text();
          throw new Error(`Groq API error (${response.status}): ${text}`);
        }

        const data = (await response.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const content = data.choices?.[0]?.message?.content?.trim();
        if (!content) {
          throw new Error('Groq returned an empty response.');
        }
        return content;
      } catch (err) {
        lastError = err;
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('Groq API error (401)') || msg.includes('Groq API error (403)')) {
          break;
        }
        if (attempt < maxAttempts) {
          await sleep(300 * attempt);
        }
      }
    }

    const groqMessage =
      lastError instanceof Error ? lastError.message : 'Groq request failed.';

    // Optional fallback to Gemini if Groq failed
    if (this.geminiClient) {
      try {
        return await this.callGeminiWithRetry(systemInstruction, userPrompt, expectJson);
      } catch (geminiErr) {
        const gemMsg = geminiErr instanceof Error ? geminiErr.message : String(geminiErr);
        throw new Error(`${groqMessage} | Fallback failed: ${gemMsg}`);
      }
    }
    throw new Error(groqMessage);
  }

  private async callGeminiWithRetry(
    systemInstruction: string,
    userPrompt: string,
    expectJson: boolean,
  ): Promise<string> {
    if (!this.geminiClient) {
      throw new Error('Gemini client is not initialized.');
    }
    const maxAttempts = 3;
    let lastError: unknown;

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      try {
        const response = await this.geminiClient.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: userPrompt,
          config: {
            systemInstruction,
            ...(expectJson ? { responseMimeType: 'application/json' } : {}),
          },
        });
        const text = response.text?.trim();
        if (!text) {
          throw new Error('Gemini returned an empty response.');
        }
        return text;
      } catch (err) {
        lastError = err;
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('403') || msg.includes('PERMISSION_DENIED')) {
          throw new Error(
            'LLM provider access denied: set GROQ_API_KEY or a billing-enabled GEMINI_API_KEY in Settings > Secrets.',
          );
        }
        if (msg.includes('API_KEY_INVALID') || msg.includes('400')) {
          throw new Error(
            'Invalid LLM API key: verify GROQ_API_KEY or GEMINI_API_KEY in Settings > Secrets.',
          );
        }
        if (attempt < maxAttempts) {
          await sleep(300 * attempt);
        }
      }
    }
    throw lastError instanceof Error ? lastError : new Error('LLM generation failed.');
  }

  async contextualizeFollowUp(params: {
    question: string;
    recentHistory: ChatTurn[];
  }): Promise<string> {
    if (params.recentHistory.length === 0) {
      return params.question;
    }

    const historyText = params.recentHistory
      .slice(-4)
      .map((m) => `${m.role === 'user' ? 'Student' : 'Tutor'}: ${m.content}`)
      .join('\n');

    const system =
      'Rewrite the student follow-up question into a standalone technical search query using the recent conversation context. Output only the standalone query, with no preamble.';
    const prompt = `Recent conversation:\n${historyText}\n\nFollow-up question: ${params.question}`;

    try {
      const rewritten = await this.callModel(system, prompt, false);
      return rewritten.length > 0 ? rewritten : params.question;
    } catch {
      return params.question;
    }
  }

  async answerQuestion(params: {
    question: string;
    chunks: IndexedChunkMatch[];
    recentHistory: ChatTurn[];
  }): Promise<string> {
    if (params.chunks.length === 0) {
      return NOT_FOUND_RESPONSE;
    }

    const contextBlock = formatChunksForPrompt(params.chunks);
    const historyBlock =
      params.recentHistory.length > 0
        ? params.recentHistory
            .slice(-6)
            .map((m) => `${m.role === 'user' ? 'Student' : 'Assistant'}: ${m.content}`)
            .join('\n')
        : 'None';

    const system = [
      'You are an academic study partner for "PDFGPT".',
      'Answer ONLY using facts explicitly present in the provided workshop note excerpts.',
      'Cite the source filenames and page numbers naturally in your answer (e.g., [filename, p. 2]).',
      `If the provided excerpts do not contain enough information to answer the question, respond with the exact sentence: "${NOT_FOUND_RESPONSE}"`,
      'Never invent facts, page numbers, or filenames. If the student asks a follow-up such as "explain that more", "give a simple example", or "explain in simpler words", build on the previous turn using all relevant details from the excerpts to explain step by step clearly.',
    ].join(' ');

    const prompt = `Recent conversation context:\n${historyBlock}\n\nRetrieved workshop note excerpts:\n${contextBlock}\n\nStudent question: ${params.question}`;

    return this.callModel(system, prompt, false);
  }

  async summarizeDocument(params: { filename: string; text: string }): Promise<string> {
    const system =
      'Summarize the provided workshop notes clearly into key concepts, definitions, and takeaways grounded strictly in the text.';
    const prompt = `Document: ${params.filename}\n\nContent:\n${params.text.slice(0, 12000)}`;
    return this.callModel(system, prompt, false);
  }

  private async callJsonWithValidation<T>(
    systemInstruction: string,
    userPrompt: string,
    validator: (parsed: unknown) => T,
  ): Promise<T> {
    let lastError: unknown;
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      const prompt =
        attempt === 1
          ? userPrompt
          : `${userPrompt}\n\nIMPORTANT: Your previous response had malformed JSON. Return strictly valid, compact RFC 8259 JSON only. Escape any internal double quotes as \\" or use single quotes inside strings.`;
      const raw = await this.callModel(systemInstruction, prompt, true);
      try {
        const parsed = extractJsonPayload(raw);
        return validator(parsed);
      } catch (err) {
        lastError = err;
      }
    }
    throw lastError instanceof Error
      ? lastError
      : new Error('Unable to parse structured response from the AI model.');
  }

  async generateFlashcards(params: {
    chunks: IndexedChunkMatch[];
    count: number;
  }): Promise<GeneratedFlashcard[]> {
    const contextBlock = formatChunksForPrompt(params.chunks);
    const system = [
      'Generate active-recall study flashcards strictly grounded in the provided workshop notes.',
      'Return ONLY a JSON array of objects with keys: "topic" (short 2-4 word topic name), "question", and "answer".',
      'Do not include markdown commentary outside JSON.',
    ].join(' ');
    const prompt = `Create ${params.count} distinct flashcards from these notes:\n\n${contextBlock}`;

    const cards = await this.callJsonWithValidation(system, prompt, validateFlashcardsJson);
    return cards.slice(0, params.count);
  }

  async generateQuiz(params: {
    chunks: IndexedChunkMatch[];
    count: number;
    topicHint?: string;
  }): Promise<GeneratedQuizQuestion[]> {
    const contextBlock = formatChunksForPrompt(params.chunks);
    const system = [
      'Create a multiple-choice quiz strictly grounded in the provided workshop note excerpts.',
      'Return ONLY a JSON array where each element has:',
      '"topic" (concise topic label), "question", "options" (array of exactly 4 distinct answer choices),',
      '"correctIndex" (integer 0-3), "explanation" (brief source-backed explanation), and "sourceRef" (e.g. "filename, p. 2").',
    ].join(' ');

    const prompt = `Create ${params.count} multiple-choice questions${
      params.topicHint ? ` focusing on "${params.topicHint}"` : ''
    } from these workshop notes:\n\n${contextBlock}`;

    const questions = await this.callJsonWithValidation(system, prompt, validateQuizJson);
    return questions.slice(0, params.count);
  }

  async generateMindMap(params: {
    chunks: IndexedChunkMatch[];
    topicHint?: string;
  }): Promise<GeneratedMindMap> {
    const contextBlock = formatChunksForPrompt(params.chunks);
    const system = [
      'Create a structured visual study mind map strictly grounded in the provided workshop note excerpts.',
      'Return ONLY one compact valid JSON object with keys:',
      '"centralTopic" (concise 2-6 word title),',
      '"branches" (array of 4-5 branch objects, each with "label", "summary" in 1 short sentence, "sourceRef" like "filename, p. 2", and "children" array of 2-3 objects with "label" and concise 1-sentence "detail").',
      'Avoid unescaped double quotes inside text values; use single quotes if quoting terms. Output JSON only with no markdown.',
    ].join(' ');

    const prompt = `Generate a concise study mind map${
      params.topicHint ? ` focused on "${params.topicHint}"` : ''
    } from these workshop notes:\n\n${contextBlock}`;

    return this.callJsonWithValidation(system, prompt, validateMindMapJson);
  }

  async explainIncorrectAnswer(params: {
    question: string;
    chosenOption: string;
    correctOption: string;
    chunks: IndexedChunkMatch[];
  }): Promise<string> {
    const contextBlock = formatChunksForPrompt(params.chunks);
    const system =
      'Explain clearly in 2-3 sentences why the student’s selected answer is incorrect and why the correct option is supported by the workshop notes, citing filename and page number.';
    const prompt = `Question: ${params.question}\nStudent chose: ${params.chosenOption}\nCorrect answer: ${params.correctOption}\n\nRelevant excerpts:\n${contextBlock}`;
    return this.callModel(system, prompt, false);
  }
}
