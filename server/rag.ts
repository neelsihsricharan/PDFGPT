import type {
  AppDatabase,
  ConversationRow,
  DocumentRow,
  FlashcardRow,
  MessageRow,
  MindMapRow,
  QuizResultRow,
  WeakTopicRow,
} from './db.ts';
import type { EmbeddingService, IndexedChunkMatch, VectorStore } from './embeddings.ts';
import {
  NOT_FOUND_RESPONSE,
  type ChatTurn,
  type GeneratedMindMap,
  type GeneratedQuizQuestion,
  type LLMClient,
} from './llm.ts';
import { chunkExtractedPages, extractPdfPages } from './pdf.ts';

export interface SourceCitation {
  documentId: number;
  filename: string;
  pageNumber: number;
  excerpt: string;
  score: number;
}

export async function ingestPdfDocument(
  db: AppDatabase,
  embeddings: EmbeddingService,
  vectorStore: VectorStore,
  userId: number,
  filename: string,
  fileSize: number,
  buffer: Buffer,
): Promise<DocumentRow> {
  const insertDoc = db.sqlite.prepare(
    `INSERT INTO documents (user_id, filename, file_size, page_count, processing_status)
     VALUES (?, ?, ?, 0, 'processing')`,
  );
  const docResult = insertDoc.run(userId, filename, fileSize);
  const documentId = Number(docResult.lastInsertRowid);

  try {
    const pages = await extractPdfPages(buffer);
    const chunks = chunkExtractedPages(pages, 500, 80);

    const insertChunk = db.sqlite.prepare(
      `INSERT INTO document_chunks (document_id, user_id, chunk_index, chunk_text, page_number, token_count)
       VALUES (?, ?, ?, ?, ?, ?)`,
    );

    const chunkRecords: Array<{ chunkId: number; text: string }> = [];
    for (const chunk of chunks) {
      const res = insertChunk.run(
        documentId,
        userId,
        chunk.chunkIndex,
        chunk.chunkText,
        chunk.pageNumber,
        chunk.tokenCount,
      );
      chunkRecords.push({
        chunkId: Number(res.lastInsertRowid),
        text: chunk.chunkText,
      });
    }

    const vectors = await embeddings.embedBatch(chunkRecords.map((c) => c.text));
    vectorStore.addDocumentVectors(
      userId,
      documentId,
      chunkRecords.map((rec, i) => ({
        chunkId: rec.chunkId,
        embedding: vectors[i],
      })),
    );

    db.sqlite
      .prepare(
        `UPDATE documents
         SET page_count = ?, processing_status = 'ready', error_message = NULL
         WHERE id = ? AND user_id = ?`,
      )
      .run(pages.length, documentId, userId);

    return db.sqlite
      .prepare('SELECT * FROM documents WHERE id = ?')
      .get(documentId) as unknown as DocumentRow;
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : 'PDF processing failed';
    db.sqlite
      .prepare(
        `UPDATE documents
         SET processing_status = 'failed', error_message = ?
         WHERE id = ? AND user_id = ?`,
      )
      .run(errorMessage, documentId, userId);
    throw err;
  }
}

export function deleteUserDocument(
  db: AppDatabase,
  vectorStore: VectorStore,
  userId: number,
  documentId: number,
): boolean {
  const existing = db.sqlite
    .prepare('SELECT id FROM documents WHERE id = ? AND user_id = ?')
    .get(documentId, userId);

  if (!existing) return false;

  vectorStore.removeDocumentVectors(userId, documentId);
  db.sqlite.prepare('DELETE FROM documents WHERE id = ? AND user_id = ?').run(documentId, userId);
  return true;
}

export async function executeRagChat(
  db: AppDatabase,
  embeddings: EmbeddingService,
  vectorStore: VectorStore,
  llm: LLMClient,
  userId: number,
  input: {
    message: string;
    conversationId?: number;
    mode: 'all' | 'document';
    documentId?: number;
  },
): Promise<{
  conversation: ConversationRow;
  userMessage: MessageRow;
  assistantMessage: MessageRow;
  sources: SourceCitation[];
}> {
  const trimmedMessage = input.message.trim();
  if (!trimmedMessage) {
    throw new Error('Question cannot be empty.');
  }

  let scopedDocumentId: number | undefined;
  if (input.mode === 'document') {
    if (!input.documentId) {
      throw new Error('A document must be selected when using Selected Document mode.');
    }
    const ownedDoc = db.sqlite
      .prepare("SELECT id FROM documents WHERE id = ? AND user_id = ? AND processing_status = 'ready'")
      .get(input.documentId, userId);
    if (!ownedDoc) {
      throw new Error('Selected document was not found or is not ready.');
    }
    scopedDocumentId = input.documentId;
  }

  let conversation: ConversationRow | undefined;
  if (input.conversationId) {
    conversation = db.sqlite
      .prepare('SELECT * FROM conversations WHERE id = ? AND user_id = ?')
      .get(input.conversationId, userId) as unknown as ConversationRow | undefined;
    if (!conversation) {
      throw new Error('Conversation not found.');
    }
  } else {
    const title =
      trimmedMessage.length > 60 ? `${trimmedMessage.slice(0, 57)}...` : trimmedMessage;
    const convRes = db.sqlite
      .prepare('INSERT INTO conversations (user_id, document_id, title) VALUES (?, ?, ?)')
      .run(userId, scopedDocumentId ?? null, title);
    conversation = db.sqlite
      .prepare('SELECT * FROM conversations WHERE id = ?')
      .get(Number(convRes.lastInsertRowid)) as unknown as ConversationRow;
  }

  // Load bounded recent history (last 6 messages) before inserting new prompt
  const recentRows = db.sqlite
    .prepare(
      `SELECT role, content, sources_json FROM messages
       WHERE conversation_id = ?
       ORDER BY id DESC LIMIT 6`,
    )
    .all(conversation.id) as unknown as Array<ChatTurn & { sources_json: string | null }>;
  const recentHistory: ChatTurn[] = recentRows
    .slice()
    .reverse()
    .map((r) => ({ role: r.role, content: r.content }));

  const isOverviewQuery =
    /\b(summarize|summary|overview|key concepts?|key definitions?|main (topics?|points?|ideas?|mechanisms?)|topics? covered|what is (this|the) (document|pdf|notes?) about|explain (this|the) (document|pdf|notes?)|compare|across all|each (pdf|document|note))\b/i.test(
      trimmedMessage,
    );

  const isFollowUpPrompt =
    recentHistory.length > 0 &&
    (/\b(that|this|it|more|detail|elaborate|simpler|simple|explain|example|clarify|expand|why|how|continue|deeper|meaning|mean|break)\b/i.test(
      trimmedMessage,
    ) ||
      trimmedMessage.split(/\s+/).length <= 7);

  const searchQuery =
    recentHistory.length > 0 && !isOverviewQuery
      ? await llm.contextualizeFollowUp({
          question: trimmedMessage,
          recentHistory,
        })
      : trimmedMessage;

  const queryEmbedding = await embeddings.embedText(searchQuery);
  let matchedChunks: IndexedChunkMatch[];
  if (isOverviewQuery) {
    matchedChunks = loadChunksForScope(db, userId, scopedDocumentId, scopedDocumentId ? 6 : 8);
  } else {
    matchedChunks = vectorStore.search(userId, queryEmbedding, searchQuery, {
      documentId: scopedDocumentId,
      topK: scopedDocumentId ? 5 : 6,
      minScore: 0.08,
    });
  }

  // On follow-up questions like "explain that more", retain prior turn's grounded chunks
  if (isFollowUpPrompt) {
    const priorSourceRefs: Array<{ documentId: number; pageNumber: number }> = [];
    for (const row of recentRows) {
      if (row.role === 'assistant' && row.sources_json) {
        try {
          const parsed = JSON.parse(row.sources_json) as Array<{
            documentId?: number;
            pageNumber?: number;
          }>;
          for (const src of parsed) {
            if (
              typeof src.documentId === 'number' &&
              typeof src.pageNumber === 'number' &&
              (scopedDocumentId === undefined || src.documentId === scopedDocumentId)
            ) {
              priorSourceRefs.push({ documentId: src.documentId, pageNumber: src.pageNumber });
            }
          }
        } catch {
          // Ignore malformed JSON
        }
        if (priorSourceRefs.length > 0) break;
      }
    }

    if (priorSourceRefs.length > 0) {
      const seenChunkIds = new Set(matchedChunks.map((c) => c.chunkId));
      const fetchPageChunks = db.sqlite.prepare(
        `SELECT dc.id AS chunkId, dc.document_id AS documentId, d.filename, dc.page_number AS pageNumber, dc.chunk_text AS chunkText
         FROM document_chunks dc
         JOIN documents d ON d.id = dc.document_id
         WHERE dc.user_id = ? AND dc.document_id = ? AND dc.page_number = ? AND d.processing_status = 'ready'
         ORDER BY dc.chunk_index ASC`,
      );
      const priorChunks: IndexedChunkMatch[] = [];
      for (const ref of priorSourceRefs) {
        const rows = fetchPageChunks.all(userId, ref.documentId, ref.pageNumber) as Array<{
          chunkId: number;
          documentId: number;
          filename: string;
          pageNumber: number;
          chunkText: string;
        }>;
        for (const r of rows) {
          if (!seenChunkIds.has(r.chunkId)) {
            seenChunkIds.add(r.chunkId);
            priorChunks.push({ ...r, score: 0.65 });
          }
        }
      }
      if (matchedChunks.length === 0) {
        matchedChunks = priorChunks.slice(0, 5);
      } else if (priorChunks.length > 0) {
        matchedChunks = [...matchedChunks, ...priorChunks].slice(0, 6);
      }
    }
  }

  let answerText: string;
  let sources: SourceCitation[] = [];

  if (matchedChunks.length === 0) {
    answerText = NOT_FOUND_RESPONSE;
  } else {
    answerText = await llm.answerQuestion({
      question: trimmedMessage,
      chunks: matchedChunks,
      recentHistory,
    });

    if (!answerText.includes(NOT_FOUND_RESPONSE)) {
      sources = matchedChunks.map((m) => ({
        documentId: m.documentId,
        filename: m.filename,
        pageNumber: m.pageNumber,
        excerpt: m.chunkText.length > 260 ? `${m.chunkText.slice(0, 257)}...` : m.chunkText,
        score: m.score,
      }));
    }
  }

  const insertMsg = db.sqlite.prepare(
    'INSERT INTO messages (conversation_id, role, content, sources_json) VALUES (?, ?, ?, ?)',
  );

  const userMsgRes = insertMsg.run(conversation.id, 'user', trimmedMessage, null);
  const assistantMsgRes = insertMsg.run(
    conversation.id,
    'assistant',
    answerText,
    JSON.stringify(sources),
  );

  db.sqlite
    .prepare("UPDATE conversations SET updated_at = datetime('now') WHERE id = ?")
    .run(conversation.id);

  const userMessage = db.sqlite
    .prepare('SELECT * FROM messages WHERE id = ?')
    .get(Number(userMsgRes.lastInsertRowid)) as unknown as MessageRow;
  const assistantMessage = db.sqlite
    .prepare('SELECT * FROM messages WHERE id = ?')
    .get(Number(assistantMsgRes.lastInsertRowid)) as unknown as MessageRow;
  const updatedConversation = db.sqlite
    .prepare('SELECT * FROM conversations WHERE id = ?')
    .get(conversation.id) as unknown as ConversationRow;

  return {
    conversation: updatedConversation,
    userMessage,
    assistantMessage,
    sources,
  };
}

export function loadChunksForScope(
  db: AppDatabase,
  userId: number,
  documentId?: number,
  limit = 8,
): IndexedChunkMatch[] {
  if (documentId) {
    const rows = db.sqlite
      .prepare(
        `SELECT dc.id AS chunkId, dc.document_id AS documentId, d.filename, dc.page_number AS pageNumber, dc.chunk_text AS chunkText
         FROM document_chunks dc
         JOIN documents d ON d.id = dc.document_id
         WHERE dc.user_id = ? AND dc.document_id = ? AND d.processing_status = 'ready'
         ORDER BY dc.page_number ASC, dc.chunk_index ASC
         LIMIT ?`,
      )
      .all(userId, documentId, limit) as Array<{
      chunkId: number;
      documentId: number;
      filename: string;
      pageNumber: number;
      chunkText: string;
    }>;
    return rows.map((r) => ({ ...r, score: 1 }));
  }

  // Round-robin across all ready documents so summaries/flashcards/quizzes span multiple PDFs
  const rows = db.sqlite
    .prepare(
      `SELECT dc.id AS chunkId, dc.document_id AS documentId, d.filename, dc.page_number AS pageNumber, dc.chunk_text AS chunkText
       FROM document_chunks dc
       JOIN documents d ON d.id = dc.document_id
       WHERE dc.user_id = ? AND d.processing_status = 'ready'
       ORDER BY dc.chunk_index ASC, d.id DESC`,
    )
    .all(userId) as Array<{
    chunkId: number;
    documentId: number;
    filename: string;
    pageNumber: number;
    chunkText: string;
  }>;

  const byDoc = new Map<number, typeof rows>();
  for (const row of rows) {
    const list = byDoc.get(row.documentId) ?? [];
    list.push(row);
    byDoc.set(row.documentId, list);
  }

  const balanced: IndexedChunkMatch[] = [];
  let round = 0;
  while (balanced.length < limit) {
    let added = false;
    for (const list of byDoc.values()) {
      if (round < list.length) {
        balanced.push({ ...list[round], score: 1 });
        added = true;
        if (balanced.length >= limit) break;
      }
    }
    if (!added) break;
    round += 1;
  }
  return balanced;
}

export async function createFlashcardsFromNotes(
  db: AppDatabase,
  llm: LLMClient,
  userId: number,
  options: { documentId?: number; count?: number },
): Promise<FlashcardRow[]> {
  if (options.documentId) {
    const owned = db.sqlite
      .prepare("SELECT id FROM documents WHERE id = ? AND user_id = ? AND processing_status = 'ready'")
      .get(options.documentId, userId);
    if (!owned) {
      throw new Error('Selected document not found or not ready.');
    }
  }

  const chunks = loadChunksForScope(db, userId, options.documentId, 8);
  if (chunks.length === 0) {
    throw new Error('Upload at least one workshop PDF before generating flashcards.');
  }

  const count = Math.min(12, Math.max(2, options.count ?? 6));
  const generated = await llm.generateFlashcards({ chunks, count });

  const insertCard = db.sqlite.prepare(
    `INSERT INTO flashcards (user_id, document_id, topic, question, answer, status)
     VALUES (?, ?, ?, ?, ?, 'unreviewed')`,
  );

  const created: FlashcardRow[] = [];
  for (const card of generated) {
    const res = insertCard.run(
      userId,
      options.documentId ?? null,
      card.topic,
      card.question,
      card.answer,
    );
    const row = db.sqlite
      .prepare('SELECT * FROM flashcards WHERE id = ?')
      .get(Number(res.lastInsertRowid)) as unknown as FlashcardRow;
    created.push(row);
  }

  return created;
}

export async function createQuizFromNotes(
  db: AppDatabase,
  embeddings: EmbeddingService,
  vectorStore: VectorStore,
  llm: LLMClient,
  userId: number,
  options: { documentId?: number; count?: number; topicHint?: string },
): Promise<GeneratedQuizQuestion[]> {
  if (options.documentId) {
    const owned = db.sqlite
      .prepare("SELECT id FROM documents WHERE id = ? AND user_id = ? AND processing_status = 'ready'")
      .get(options.documentId, userId);
    if (!owned) {
      throw new Error('Selected document not found or not ready.');
    }
  }

  let chunks: IndexedChunkMatch[] = [];
  const trimmedHint = options.topicHint?.trim();
  if (trimmedHint) {
    const topicEmbedding = await embeddings.embedText(trimmedHint);
    chunks = vectorStore.search(userId, topicEmbedding, trimmedHint, {
      documentId: options.documentId,
      topK: 8,
      minScore: 0.04,
    });
  }

  if (chunks.length === 0) {
    chunks = loadChunksForScope(db, userId, options.documentId, 10);
  } else if (chunks.length < 4) {
    const fallback = loadChunksForScope(db, userId, options.documentId, 6);
    const seen = new Set(chunks.map((c) => c.chunkId));
    for (const c of fallback) {
      if (!seen.has(c.chunkId)) {
        seen.add(c.chunkId);
        chunks.push(c);
        if (chunks.length >= 8) break;
      }
    }
  }

  if (chunks.length === 0) {
    throw new Error('Upload at least one workshop PDF before generating a quiz.');
  }

  const count = Math.min(10, Math.max(2, options.count ?? 5));
  return llm.generateQuiz({ chunks, count, topicHint: trimmedHint });
}

export async function createMindMapFromNotes(
  db: AppDatabase,
  embeddings: EmbeddingService,
  vectorStore: VectorStore,
  llm: LLMClient,
  userId: number,
  options: { documentId?: number; topicHint?: string },
): Promise<{ mindMap: MindMapRow; tree: GeneratedMindMap }> {
  if (options.documentId) {
    const owned = db.sqlite
      .prepare("SELECT id FROM documents WHERE id = ? AND user_id = ? AND processing_status = 'ready'")
      .get(options.documentId, userId);
    if (!owned) {
      throw new Error('Selected document not found or not ready.');
    }
  }

  let chunks: IndexedChunkMatch[] = [];
  const trimmedHint = options.topicHint?.trim();
  if (trimmedHint) {
    const topicEmbedding = await embeddings.embedText(trimmedHint);
    chunks = vectorStore.search(userId, topicEmbedding, trimmedHint, {
      documentId: options.documentId,
      topK: 6,
      minScore: 0.04,
    });
  }

  if (chunks.length === 0) {
    chunks = loadChunksForScope(db, userId, options.documentId, 7);
  }

  if (chunks.length === 0) {
    throw new Error('Upload at least one workshop PDF before generating a mind map.');
  }

  const tree = await llm.generateMindMap({ chunks, topicHint: trimmedHint });
  const title = trimmedHint ? `${tree.centralTopic} (${trimmedHint})` : tree.centralTopic;

  const insertRes = db.sqlite
    .prepare(
      `INSERT INTO mind_maps (user_id, document_id, title, central_topic, tree_json)
       VALUES (?, ?, ?, ?, ?)`,
    )
    .run(userId, options.documentId ?? null, title, tree.centralTopic, JSON.stringify(tree));

  const mindMap = db.sqlite
    .prepare(
      `SELECT m.*, d.filename AS document_filename
       FROM mind_maps m
       LEFT JOIN documents d ON d.id = m.document_id
       WHERE m.id = ?`,
    )
    .get(Number(insertRes.lastInsertRowid)) as unknown as MindMapRow;

  return { mindMap, tree };
}

export interface QuizSubmissionItem {
  topic: string;
  question: string;
  options: [string, string, string, string];
  correctIndex: number;
  selectedIndex: number;
  explanation?: string;
  sourceRef?: string;
}

export interface GradedQuizItem extends QuizSubmissionItem {
  isCorrect: boolean;
  detailedExplanation: string;
}

export async function gradeAndPersistQuiz(
  db: AppDatabase,
  embeddings: EmbeddingService,
  vectorStore: VectorStore,
  llm: LLMClient,
  userId: number,
  input: {
    documentId?: number;
    items: QuizSubmissionItem[];
  },
): Promise<{
  quizResult: QuizResultRow;
  gradedItems: GradedQuizItem[];
  weakTopics: WeakTopicRow[];
}> {
  if (!Array.isArray(input.items) || input.items.length === 0) {
    throw new Error('Quiz submission must include at least one answered question.');
  }

  const gradedItems: GradedQuizItem[] = [];
  let totalScore = 0;

  // Track topic-level results for this quiz submission
  const topicStats = new Map<string, { correct: number; total: number }>();

  for (const item of input.items) {
    const isCorrect = item.selectedIndex === item.correctIndex;
    if (isCorrect) totalScore += 1;

    const topicName = (item.topic || 'Workshop Concepts').trim();
    const stat = topicStats.get(topicName) ?? { correct: 0, total: 0 };
    stat.total += 1;
    if (isCorrect) stat.correct += 1;
    topicStats.set(topicName, stat);

    let detailedExplanation =
      item.explanation ||
      `The correct option is "${item.options[item.correctIndex]}".`;

    if (!isCorrect) {
      const qEmbed = await embeddings.embedText(item.question);
      const supporting = vectorStore.search(userId, qEmbed, item.question, {
        documentId: input.documentId,
        topK: 3,
        minScore: 0.08,
      });
      if (supporting.length > 0) {
        try {
          detailedExplanation = await llm.explainIncorrectAnswer({
            question: item.question,
            chosenOption: item.options[item.selectedIndex] ?? 'No option selected',
            correctOption: item.options[item.correctIndex],
            chunks: supporting,
          });
        } catch {
          // Keep fallback source explanation
        }
      }
    }

    gradedItems.push({
      ...item,
      isCorrect,
      detailedExplanation,
    });
  }

  const primaryTopic =
    topicStats.size === 1
      ? Array.from(topicStats.keys())[0]
      : Array.from(topicStats.keys()).slice(0, 2).join(' & ');

  const insertQuiz = db.sqlite.prepare(
    `INSERT INTO quiz_results (user_id, document_id, topic, score, total_questions, details_json)
     VALUES (?, ?, ?, ?, ?, ?)`,
  );
  const quizRes = insertQuiz.run(
    userId,
    input.documentId ?? null,
    primaryTopic,
    totalScore,
    input.items.length,
    JSON.stringify(gradedItems),
  );

  // Upsert weak topics
  const selectTopic = db.sqlite.prepare(
    'SELECT * FROM weak_topics WHERE user_id = ? AND topic = ?',
  );
  const insertTopic = db.sqlite.prepare(
    `INSERT INTO weak_topics (user_id, topic, correct_count, total_attempts, accuracy, attempt_count)
     VALUES (?, ?, ?, ?, ?, 1)`,
  );
  const updateTopic = db.sqlite.prepare(
    `UPDATE weak_topics
     SET correct_count = ?, total_attempts = ?, accuracy = ?, attempt_count = ?, updated_at = datetime('now')
     WHERE id = ?`,
  );

  for (const [topic, stat] of topicStats.entries()) {
    const existing = selectTopic.get(userId, topic) as unknown as WeakTopicRow | undefined;
    if (!existing) {
      const accuracy = Math.round((stat.correct / stat.total) * 1000) / 10;
      insertTopic.run(userId, topic, stat.correct, stat.total, accuracy);
    } else {
      const newCorrect = existing.correct_count + stat.correct;
      const newTotal = existing.total_attempts + stat.total;
      const newAccuracy = Math.round((newCorrect / newTotal) * 1000) / 10;
      updateTopic.run(
        newCorrect,
        newTotal,
        newAccuracy,
        existing.attempt_count + 1,
        existing.id,
      );
    }
  }

  const quizResult = db.sqlite
    .prepare('SELECT * FROM quiz_results WHERE id = ?')
    .get(Number(quizRes.lastInsertRowid)) as unknown as QuizResultRow;

  const weakTopics = db.sqlite
    .prepare('SELECT * FROM weak_topics WHERE user_id = ? ORDER BY accuracy ASC, total_attempts DESC')
    .all(userId) as unknown as WeakTopicRow[];

  return { quizResult, gradedItems, weakTopics };
}
