import { GoogleGenAI } from '@google/genai';
import type { AppDatabase } from './db.ts';

export const EMBEDDING_DIM = 384;

export interface IndexedChunkMatch {
  chunkId: number;
  documentId: number;
  filename: string;
  pageNumber: number;
  chunkText: string;
  score: number;
}

export function normalizeVector(vec: number[]): number[] {
  let normSq = 0;
  for (let i = 0; i < vec.length; i += 1) {
    normSq += vec[i] * vec[i];
  }
  const norm = Math.sqrt(normSq);
  if (norm === 0) return vec.slice();
  return vec.map((v) => v / norm);
}

export function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  let dot = 0;
  for (let i = 0; i < len; i += 1) {
    dot += a[i] * b[i];
  }
  return dot;
}

function fnv1aHash(token: string, seed = 2166136261): number {
  let hash = seed >>> 0;
  for (let i = 0; i < token.length; i += 1) {
    hash ^= token.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

const STOP_WORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of',
  'with', 'by', 'is', 'are', 'was', 'were', 'be', 'been', 'being', 'this',
  'that', 'these', 'those', 'it', 'its', 'as', 'from', 'into', 'about', 'what',
  'which', 'who', 'whom', 'how', 'when', 'where', 'why', 'can', 'could', 'will',
  'would', 'should', 'do', 'does', 'did', 'has', 'have', 'had', 'not',
]);

export function tokenizeForEmbedding(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 1 && !STOP_WORDS.has(w));
}

export function computeLocalSemanticVector(text: string, dim = EMBEDDING_DIM): number[] {
  const vec = new Array<number>(dim).fill(0);
  const tokens = tokenizeForEmbedding(text);

  if (tokens.length === 0) {
    vec[0] = 1;
    return vec;
  }

  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    // Unigram projection with signed hashing
    const h1 = fnv1aHash(token, 2166136261);
    const sign1 = (h1 & 1) === 0 ? 1 : -1;
    vec[h1 % dim] += sign1 * 2.0;

    // Character trigram subword hashing for morphological matching (e.g. connect/connection)
    if (token.length >= 4) {
      for (let j = 0; j <= token.length - 3; j += 1) {
        const tri = token.slice(j, j + 3);
        const ht = fnv1aHash(tri, 314159265);
        const signt = (ht & 1) === 0 ? 1 : -1;
        vec[ht % dim] += signt * 0.45;
      }
    }

    // Bigram phrase projection
    if (i + 1 < tokens.length) {
      const bigram = `${token}_${tokens[i + 1]}`;
      const hb = fnv1aHash(bigram, 161803398);
      const signb = (hb & 1) === 0 ? 1 : -1;
      vec[hb % dim] += signb * 1.4;
    }
  }

  return normalizeVector(vec);
}

export class EmbeddingService {
  private aiClient: GoogleGenAI | null = null;
  private useRemoteEmbeddings: boolean;

  constructor(options?: { useRemoteEmbeddings?: boolean }) {
    const apiKey = process.env.GEMINI_API_KEY;
    const remoteEnabled =
      options?.useRemoteEmbeddings ??
      (Boolean(apiKey) &&
        apiKey !== 'MY_GEMINI_API_KEY' &&
        process.env.EMBEDDING_MODE !== 'local');
    this.useRemoteEmbeddings = remoteEnabled;
    if (this.useRemoteEmbeddings && apiKey) {
      this.aiClient = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });
    }
  }

  async embedText(text: string): Promise<number[]> {
    const [single] = await this.embedBatch([text]);
    return single;
  }

  async embedBatch(texts: string[]): Promise<number[][]> {
    if (texts.length === 0) return [];

    if (this.useRemoteEmbeddings && this.aiClient) {
      try {
        const vectors: number[][] = [];
        for (const text of texts) {
          const res = await this.aiClient.models.embedContent({
            model: 'gemini-embedding-2',
            contents: text,
          });
          const values = res.embeddings?.[0]?.values;
          if (Array.isArray(values) && values.length > 0) {
            vectors.push(normalizeVector(values));
          } else {
            vectors.push(computeLocalSemanticVector(text));
          }
        }
        return vectors;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('403') || msg.includes('PERMISSION_DENIED') || msg.includes('API_KEY')) {
          this.useRemoteEmbeddings = false;
        }
        return texts.map((t) => computeLocalSemanticVector(t));
      }
    }

    return texts.map((t) => computeLocalSemanticVector(t));
  }
}

interface CachedVectorItem {
  vectorId: number;
  userId: number;
  documentId: number;
  chunkId: number;
  embedding: number[];
}

export class VectorStore {
  private readonly db: AppDatabase;
  private readonly userCache = new Map<number, CachedVectorItem[]>();

  constructor(db: AppDatabase) {
    this.db = db;
  }

  private loadUserVectors(userId: number): CachedVectorItem[] {
    const cached = this.userCache.get(userId);
    if (cached) return cached;

    const rows = this.db.sqlite
      .prepare(
        'SELECT id, user_id, document_id, chunk_id, embedding_json FROM vector_entries WHERE user_id = ?',
      )
      .all(userId) as Array<{
      id: number;
      user_id: number;
      document_id: number;
      chunk_id: number;
      embedding_json: string;
    }>;

    const parsed: CachedVectorItem[] = rows.map((row) => ({
      vectorId: row.id,
      userId: row.user_id,
      documentId: row.document_id,
      chunkId: row.chunk_id,
      embedding: JSON.parse(row.embedding_json) as number[],
    }));
    this.userCache.set(userId, parsed);
    return parsed;
  }

  addDocumentVectors(
    userId: number,
    documentId: number,
    items: Array<{ chunkId: number; embedding: number[] }>,
  ): void {
    const insertStmt = this.db.sqlite.prepare(
      'INSERT INTO vector_entries (user_id, document_id, chunk_id, embedding_json) VALUES (?, ?, ?, ?)',
    );
    const current = this.loadUserVectors(userId);

    for (const item of items) {
      const normalized = normalizeVector(item.embedding);
      const result = insertStmt.run(
        userId,
        documentId,
        item.chunkId,
        JSON.stringify(normalized),
      );
      current.push({
        vectorId: Number(result.lastInsertRowid),
        userId,
        documentId,
        chunkId: item.chunkId,
        embedding: normalized,
      });
    }
  }

  removeDocumentVectors(userId: number, documentId: number): void {
    this.db.sqlite
      .prepare('DELETE FROM vector_entries WHERE user_id = ? AND document_id = ?')
      .run(userId, documentId);
    const cached = this.userCache.get(userId);
    if (cached) {
      this.userCache.set(
        userId,
        cached.filter((v) => v.documentId !== documentId),
      );
    }
  }

  async rebuildUserIndex(userId: number, embeddings: EmbeddingService): Promise<number> {
    this.db.sqlite.prepare('DELETE FROM vector_entries WHERE user_id = ?').run(userId);
    this.userCache.delete(userId);

    const chunks = this.db.sqlite
      .prepare(
        'SELECT id, document_id, chunk_text FROM document_chunks WHERE user_id = ? ORDER BY id ASC',
      )
      .all(userId) as Array<{ id: number; document_id: number; chunk_text: string }>;

    if (chunks.length === 0) return 0;

    const vectors = await embeddings.embedBatch(chunks.map((c) => c.chunk_text));
    const insertStmt = this.db.sqlite.prepare(
      'INSERT INTO vector_entries (user_id, document_id, chunk_id, embedding_json) VALUES (?, ?, ?, ?)',
    );
    const items: CachedVectorItem[] = [];

    for (let i = 0; i < chunks.length; i += 1) {
      const normalized = normalizeVector(vectors[i]);
      const result = insertStmt.run(
        userId,
        chunks[i].document_id,
        chunks[i].id,
        JSON.stringify(normalized),
      );
      items.push({
        vectorId: Number(result.lastInsertRowid),
        userId,
        documentId: chunks[i].document_id,
        chunkId: chunks[i].id,
        embedding: normalized,
      });
    }

    this.userCache.set(userId, items);
    return items.length;
  }

  search(
    userId: number,
    queryEmbedding: number[],
    queryText: string,
    options?: { documentId?: number; topK?: number; minScore?: number },
  ): IndexedChunkMatch[] {
    const topK = options?.topK ?? 5;
    const minScore = options?.minScore ?? 0.12;
    const normalizedQuery = normalizeVector(queryEmbedding);
    const queryTokens = new Set(tokenizeForEmbedding(queryText));

    const candidates = this.loadUserVectors(userId).filter((item) => {
      if (options?.documentId !== undefined) {
        return item.documentId === options.documentId;
      }
      return true;
    });

    if (candidates.length === 0) return [];

    // Fetch chunk & document metadata for matching chunks
    const chunkRows = this.db.sqlite
      .prepare(
        `SELECT dc.id AS chunk_id, dc.document_id, dc.page_number, dc.chunk_text, d.filename
         FROM document_chunks dc
         JOIN documents d ON d.id = dc.document_id
         WHERE dc.user_id = ?`,
      )
      .all(userId) as Array<{
      chunk_id: number;
      document_id: number;
      page_number: number;
      chunk_text: string;
      filename: string;
    }>;

    const chunkMap = new Map(chunkRows.map((row) => [row.chunk_id, row]));

    const scored: IndexedChunkMatch[] = [];
    for (const entry of candidates) {
      const meta = chunkMap.get(entry.chunkId);
      if (!meta) continue;

      const vectorScore =
        entry.embedding.length === normalizedQuery.length
          ? cosineSimilarity(normalizedQuery, entry.embedding)
          : cosineSimilarity(
              computeLocalSemanticVector(queryText),
              computeLocalSemanticVector(meta.chunk_text),
            );

      // Lexical overlap recall guard so exact technical acronyms (e.g. TCP, ACK, LRU) boost precision
      let lexicalOverlap = 0;
      if (queryTokens.size > 0) {
        const chunkTokens = new Set(tokenizeForEmbedding(meta.chunk_text));
        let hits = 0;
        for (const qt of queryTokens) {
          if (chunkTokens.has(qt)) hits += 1;
        }
        lexicalOverlap = hits / queryTokens.size;
      }

      const combinedScore = Math.max(vectorScore, vectorScore * 0.75 + lexicalOverlap * 0.35);

      if (combinedScore >= minScore || lexicalOverlap >= 0.25) {
        scored.push({
          chunkId: meta.chunk_id,
          documentId: meta.document_id,
          filename: meta.filename,
          pageNumber: meta.page_number,
          chunkText: meta.chunk_text,
          score: Number(combinedScore.toFixed(4)),
        });
      }
    }

    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, topK);
  }
}
