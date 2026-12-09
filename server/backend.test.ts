import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { AppDatabase } from './db.ts';
import {
  EmbeddingService,
  VectorStore,
  cosineSimilarity,
  normalizeVector,
} from './embeddings.ts';
import {
  NOT_FOUND_RESPONSE,
  extractJsonPayload,
  validateFlashcardsJson,
  validateMindMapJson,
  validateQuizJson,
  type LLMClient,
} from './llm.ts';
import { chunkExtractedPages, extractPdfPages } from './pdf.ts';
import { createApiRouter } from './routes.ts';

/**
 * Generates a valid multi-page PDF binary buffer with selectable text on each page.
 */
function buildTestPdfBuffer(pagesText: string[]): Buffer {
  const objects: string[] = [];
  const pageObjectIds: number[] = [];

  // 1: Catalog, 2: Pages, 3: Helvetica font
  const fontObjId = 3;
  let nextId = 4;

  for (const text of pagesText) {
    const contentId = nextId++;
    const pageId = nextId++;
    pageObjectIds.push(pageId);

    const words = text.split(' ');
    const lines: string[] = [];
    for (let i = 0; i < words.length; i += 12) {
      const line = words.slice(i, i + 12).join(' ');
      const escaped = line.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
      lines.push(`(${escaped}) Tj\n0 -16 Td`);
    }
    const stream = `BT\n/F1 12 Tf\n72 740 Td\n${lines.join('\n')}\nET`;
    objects[contentId] = `${contentId} 0 obj\n<< /Length ${Buffer.byteLength(stream, 'latin1')} >>\nstream\n${stream}\nendstream\nendobj\n`;
    objects[pageId] = `${pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${contentId} 0 R /Resources << /Font << /F1 ${fontObjId} 0 R >> >> >>\nendobj\n`;
  }

  objects[1] = `1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n`;
  objects[2] = `2 0 obj\n<< /Type /Pages /Kids [${pageObjectIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageObjectIds.length} >>\nendobj\n`;
  objects[3] = `3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n`;

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (let id = 1; id < nextId; id += 1) {
    offsets[id] = Buffer.byteLength(pdf, 'latin1');
    pdf += objects[id];
  }

  const xrefOffset = Buffer.byteLength(pdf, 'latin1');
  pdf += `xref\n0 ${nextId}\n0000000000 65535 f \n`;
  for (let id = 1; id < nextId; id += 1) {
    pdf += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${nextId} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(pdf, 'latin1');
}

function createMockLlm(): LLMClient {
  return {
    async contextualizeFollowUp({ question, recentHistory }) {
      if (
        question.toLowerCase().includes('simple') &&
        recentHistory.some((h) => h.content.toLowerCase().includes('tcp'))
      ) {
        return 'TCP connection-oriented protocol reliable delivery';
      }
      return question;
    },
    async answerQuestion({ question, chunks, recentHistory }) {
      const combined = chunks.map((c) => c.chunkText.toLowerCase()).join(' ');
      if (
        question.toLowerCase().includes('quantum gravity') &&
        !combined.includes('quantum gravity')
      ) {
        return NOT_FOUND_RESPONSE;
      }
      if (
        question.toLowerCase().includes('simple') &&
        recentHistory.some((h) => h.content.toLowerCase().includes('tcp'))
      ) {
        return `In simple words, TCP creates a reliable two-way connection before sending packets [${chunks[0].filename}, p. ${chunks[0].pageNumber}].`;
      }
      return `Based on ${chunks[0].filename} (p. ${chunks[0].pageNumber}): ${chunks[0].chunkText.slice(0, 120)}`;
    },
    async summarizeDocument({ filename, text }) {
      return `Summary of ${filename}: ${text.slice(0, 80)}`;
    },
    async generateFlashcards({ chunks, count }) {
      return Array.from({ length: Math.min(count, 2) }, (_, idx) => ({
        topic: idx === 0 ? 'TCP Transport' : 'Virtual Memory',
        question: `What key concept appears in ${chunks[0].filename} p.${chunks[0].pageNumber} (#${idx + 1})?`,
        answer: chunks[0].chunkText.slice(0, 90),
      }));
    },
    async generateQuiz({ chunks, count, topicHint }) {
      const sourceChunk =
        (topicHint
          ? chunks.find((c) => c.chunkText.toLowerCase().includes(topicHint.toLowerCase().split(' ')[0]))
          : undefined) ?? chunks[0];
      return Array.from({ length: Math.min(count, 2) }, (_, idx) => ({
        topic: idx === 0 ? 'TCP Transport' : 'Memory Paging',
        question: `Quiz Q${idx + 1} from ${sourceChunk.filename}?`,
        options: ['Option A (Correct)', 'Option B', 'Option C', 'Option D'],
        correctIndex: 0,
        explanation: `Supported by ${sourceChunk.filename}, p. ${sourceChunk.pageNumber}.`,
        sourceRef: `${sourceChunk.filename}, p. ${sourceChunk.pageNumber}`,
      }));
    },
    async explainIncorrectAnswer({ correctOption, chunks }) {
      return `Incorrect choice. According to ${chunks[0].filename} (p. ${chunks[0].pageNumber}), the correct answer is "${correctOption}".`;
    },
    async generateMindMap({ chunks, topicHint }) {
      const source = chunks[0];
      return {
        centralTopic: topicHint || `Concepts from ${source.filename}`,
        branches: [
          {
            label: 'Core Principles',
            summary: source.chunkText.slice(0, 80),
            sourceRef: `${source.filename}, p. ${source.pageNumber}`,
            children: [
              {
                label: 'Key Mechanism',
                detail: source.chunkText.slice(0, 100),
              },
              {
                label: 'Practical Application',
                detail: `Derived from ${source.filename} page ${source.pageNumber}.`,
              },
            ],
          },
          {
            label: 'Revision Focus',
            summary: 'Important definitions and relationships from the workshop PDF.',
            sourceRef: `${source.filename}, p. ${source.pageNumber}`,
            children: [
              {
                label: 'Review Check',
                detail: 'Practice recall with flashcards and timed quizzes.',
              },
            ],
          },
        ],
      };
    },
  };
}

async function startTestApp(dbPath: string) {
  const db = new AppDatabase(dbPath);
  const embeddings = new EmbeddingService({ useRemoteEmbeddings: false });
  const vectorStore = new VectorStore(db);
  const llm = createMockLlm();

  const app = express();
  app.use(express.json());
  app.use('/api', createApiRouter({ db, embeddings, vectorStore, llm }));

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}/api`;

  return {
    baseUrl,
    db,
    embeddings,
    vectorStore,
    close: async () => {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      db.close();
    },
  };
}

test('PDF extraction preserves page numbers and chunking handles ~500 token windows with overlap', async () => {
  const longPage = Array.from({ length: 700 }, (_, i) => `word${i}`).join(' ');
  const pdfBuffer = buildTestPdfBuffer([
    'TCP is a connection-oriented transport layer protocol using three-way handshake.',
    longPage,
  ]);

  const pages = await extractPdfPages(pdfBuffer);
  assert.equal(pages.length, 2);
  assert.equal(pages[0].pageNumber, 1);
  assert.equal(pages[1].pageNumber, 2);
  assert(pages[0].text.includes('TCP'));

  const chunks = chunkExtractedPages(pages, 500, 80);
  assert(chunks.length >= 3, 'Expected page 2 with 700 words to split into multiple overlapping chunks');
  assert.equal(chunks[0].pageNumber, 1);
  assert.equal(chunks[1].pageNumber, 2);
  assert.equal(chunks[2].pageNumber, 2);

  // Empty or invalid PDF throws descriptive error
  await assert.rejects(() => extractPdfPages(Buffer.from('not a pdf')), /Invalid PDF/);
});

test('Embedding normalization, JSON validation, and vector similarity work deterministically', async () => {
  const normalized = normalizeVector([3, 4]);
  const norm = Math.sqrt(normalized[0] ** 2 + normalized[1] ** 2);
  assert(Math.abs(norm - 1.0) < 1e-6);

  const svc = new EmbeddingService({ useRemoteEmbeddings: false });
  const vTcp = await svc.embedText('TCP three-way handshake reliable transport');
  const vTcpQuery = await svc.embedText('How does TCP handshake work?');
  const vCooking = await svc.embedText('chocolate cake baking oven temperature');
  assert(cosineSimilarity(vTcp, vTcpQuery) > cosineSimilarity(vTcp, vCooking));

  const fc = validateFlashcardsJson(
    extractJsonPayload('```json\n[{"topic":"TCP","question":"What is TCP?","answer":"A protocol"}]\n```'),
  );
  assert.equal(fc.length, 1);

  const qz = validateQuizJson([
    {
      topic: 'TCP',
      question: 'Which flag starts TCP handshake?',
      options: ['SYN', 'FIN', 'RST', 'URG'],
      correctIndex: 0,
    },
  ]);
  assert.equal(qz[0].correctIndex, 0);

  // Repair malformed LLM JSON (unescaped internal quotes, missing commas, trailing commas)
  const messyJson = `{
    "centralTopic": "TCP & "Reliability" Protocols"
    "branches": [
      {
        "label": "Slow Start",
        "summary": "Uses "congestion window" growth
over RTTs",
        "sourceRef": "notes.pdf, p. 1",
        "children": [
          { "label": "ACK Clocking", "detail": "Triggers on each "ACK" packet", },
        ],
      },
    ],
  }`;
  const repairedMap = validateMindMapJson(extractJsonPayload(messyJson));
  assert.equal(repairedMap.branches.length, 1);
  assert.equal(repairedMap.branches[0].children.length, 1);
  assert(repairedMap.centralTopic.includes('Reliability'));
});

test('Full end-to-end backend: auth, isolation, multi-PDF RAG, follow-ups, deletion, flashcards, quizzes, weak topics, persistence', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'notesphere-test-'));
  const dbPath = path.join(tmpDir, 'test.db');

  const ctx = await startTestApp(dbPath);
  try {
    // 1. Unauthorized check
    const unauthRes = await fetch(`${ctx.baseUrl}/documents`);
    assert.equal(unauthRes.status, 401);

    // 2. Register Student A & login
    const regA = await fetch(`${ctx.baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Alice', email: 'alice@uni.edu', password: 'password123' }),
    });
    assert.equal(regA.status, 201);
    const dataA = (await regA.json()) as { access_token: string; user: { id: number } };
    assert.ok(dataA.access_token);

    // Duplicate registration rejected
    const dupA = await fetch(`${ctx.baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Alice', email: 'alice@uni.edu', password: 'password123' }),
    });
    assert.equal(dupA.status, 409);

    // Login check
    const loginA = await fetch(`${ctx.baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'alice@uni.edu', password: 'password123' }),
    });
    assert.equal(loginA.status, 200);
    const tokenA = ((await loginA.json()) as { access_token: string }).access_token;

    // /auth/me check
    const meA = await fetch(`${ctx.baseUrl}/auth/me`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.equal(meA.status, 200);

    // 3. Upload 2 PDFs as Student A
    const tcpPdf = buildTestPdfBuffer([
      'TCP is a connection-oriented transport protocol that guarantees ordered delivery using sequence numbers and ACKs.',
      'Congestion control in TCP uses slow start and congestion avoidance windows.',
    ]);
    const osPdf = buildTestPdfBuffer([
      'Virtual memory maps virtual addresses to physical page frames via page tables and TLB.',
    ]);

    const form = new FormData();
    form.append('files', new Blob([new Uint8Array(tcpPdf)], { type: 'application/pdf' }), 'networking_notes.pdf');
    form.append('files', new Blob([new Uint8Array(osPdf)], { type: 'application/pdf' }), 'os_notes.pdf');

    const uploadRes = await fetch(`${ctx.baseUrl}/documents/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
      body: form,
    });
    assert.equal(uploadRes.status, 201);
    const uploadJson = (await uploadRes.json()) as { documents: Array<{ id: number; filename: string; page_count: number }> };
    assert.equal(uploadJson.documents.length, 2);
    const tcpDoc = uploadJson.documents.find((d) => d.filename === 'networking_notes.pdf')!;
    const osDoc = uploadJson.documents.find((d) => d.filename === 'os_notes.pdf')!;
    assert.equal(tcpDoc.page_count, 2);

    // 3b. Broad summary/overview query retrieves representative chunks
    const summaryChat = await fetch(`${ctx.baseUrl}/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({
        message: 'Summarize the core concepts covered in these workshop notes.',
        mode: 'all',
      }),
    });
    assert.equal(summaryChat.status, 200);
    const summaryJson = (await summaryChat.json()) as {
      assistantMessage: { content: string };
      sources: Array<{ filename: string }>;
    };
    assert.notEqual(summaryJson.assistantMessage.content, NOT_FOUND_RESPONSE);
    assert(summaryJson.sources.length > 0);

    // 4. All Notes chat + Follow-up conversation
    const chat1 = await fetch(`${ctx.baseUrl}/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({ message: 'What is TCP?', mode: 'all' }),
    });
    assert.equal(chat1.status, 200);
    const chat1Json = (await chat1.json()) as {
      conversation: { id: number };
      assistantMessage: { content: string };
      sources: Array<{ filename: string; pageNumber: number }>;
    };
    assert(chat1Json.sources.some((s) => s.filename === 'networking_notes.pdf'));

    const chatFollowUp = await fetch(`${ctx.baseUrl}/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({
        message: 'Explain that in simple words.',
        mode: 'all',
        conversation_id: chat1Json.conversation.id,
      }),
    });
    assert.equal(chatFollowUp.status, 200);
    const followJson = (await chatFollowUp.json()) as { assistantMessage: { content: string } };
    assert(followJson.assistantMessage.content.toLowerCase().includes('simple words'));

    // Vague follow-up without keyword overlap retains prior turn's grounded source chunks
    const vagueFollowUp = await fetch(`${ctx.baseUrl}/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({
        message: 'Explain that more',
        mode: 'all',
        conversation_id: chat1Json.conversation.id,
      }),
    });
    assert.equal(vagueFollowUp.status, 200);
    const vagueJson = (await vagueFollowUp.json()) as {
      assistantMessage: { content: string };
      sources: Array<{ filename: string; pageNumber: number }>;
    };
    assert.notEqual(vagueJson.assistantMessage.content, NOT_FOUND_RESPONSE);
    assert(vagueJson.sources.some((s) => s.filename === 'networking_notes.pdf'));

    // 5. Selected Document isolation + ungrounded refusal
    const scopedOsChat = await fetch(`${ctx.baseUrl}/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({
        message: 'Explain quantum gravity string manifolds',
        mode: 'document',
        document_id: osDoc.id,
      }),
    });
    assert.equal(scopedOsChat.status, 200);
    const scopedJson = (await scopedOsChat.json()) as {
      assistantMessage: { content: string };
      sources: unknown[];
    };
    assert.equal(scopedJson.assistantMessage.content, NOT_FOUND_RESPONSE);
    assert.equal(scopedJson.sources.length, 0);

    // 6. Student B isolation check
    const regB = await fetch(`${ctx.baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Bob', email: 'bob@uni.edu', password: 'password123' }),
    });
    const tokenB = ((await regB.json()) as { access_token: string }).access_token;

    const docsB = await fetch(`${ctx.baseUrl}/documents`, {
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    assert.equal(((await docsB.json()) as { documents: unknown[] }).documents.length, 0);

    const stealDoc = await fetch(`${ctx.baseUrl}/documents/${tcpDoc.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    assert.equal(stealDoc.status, 404);

    // 7. Flashcards generation + status update
    const genFc = await fetch(`${ctx.baseUrl}/flashcards/generate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({ document_id: tcpDoc.id, count: 2 }),
    });
    assert.equal(genFc.status, 201);
    const fcJson = (await genFc.json()) as { flashcards: Array<{ id: number }> };
    assert.equal(fcJson.flashcards.length, 2);

    const patchFc = await fetch(`${ctx.baseUrl}/flashcards/${fcJson.flashcards[0].id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({ status: 'known' }),
    });
    assert.equal(patchFc.status, 200);

    // 8. Quiz generation + submission + weak-topic aggregation
    const genQuiz = await fetch(`${ctx.baseUrl}/quiz/generate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({ document_id: tcpDoc.id, count: 2 }),
    });
    assert.equal(genQuiz.status, 200);
    const quizQ = ((await genQuiz.json()) as {
      questions: Array<{
        topic: string;
        question: string;
        options: [string, string, string, string];
        correctIndex: number;
      }>;
    }).questions;

    const submitQuiz = await fetch(`${ctx.baseUrl}/quiz/submit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({
        document_id: tcpDoc.id,
        items: [
          { ...quizQ[0], selectedIndex: 0 }, // correct
          { ...quizQ[1], selectedIndex: 2 }, // wrong -> weak topic!
        ],
      }),
    });
    assert.equal(submitQuiz.status, 201);
    const submitJson = (await submitQuiz.json()) as {
      quizResult: { score: number; total_questions: number };
      gradedItems: Array<{ isCorrect: boolean; detailedExplanation: string }>;
      weakTopics: Array<{ topic: string; accuracy: number }>;
    };
    assert.equal(submitJson.quizResult.score, 1);
    assert.equal(submitJson.gradedItems[1].isCorrect, false);
    assert(submitJson.gradedItems[1].detailedExplanation.length > 10);

    const weakRes = await fetch(`${ctx.baseUrl}/analytics/weak-topics`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    const weakJson = (await weakRes.json()) as {
      weak_topics: Array<{ topic: string }>;
      recommendations: Array<{ topic: string; recommendation: string }>;
    };
    assert.equal(weakJson.weak_topics.length, 1);
    assert.equal(weakJson.weak_topics[0].topic, 'Memory Paging');
    assert(weakJson.recommendations.some((r) => r.topic === 'Memory Paging'));

    // 8b. Topic-focused revision quiz retrieves excerpts matching weak topic across multiple PDFs
    const focusedQuiz = await fetch(`${ctx.baseUrl}/quiz/generate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({ document_id: null, count: 2, topic: 'Virtual Memory' }),
    });
    assert.equal(focusedQuiz.status, 200);
    const focusedJson = (await focusedQuiz.json()) as {
      questions: Array<{ sourceRef: string }>;
    };
    assert(focusedJson.questions[0].sourceRef.includes('os_notes.pdf'));

    // 8c. Student B isolation for quiz scores, weak topics, flashcards, and conversations
    const [quizHistB, weakB, fcB, convB, stealConvB, stealFcB] = await Promise.all([
      fetch(`${ctx.baseUrl}/quiz/history`, { headers: { Authorization: `Bearer ${tokenB}` } }),
      fetch(`${ctx.baseUrl}/analytics/weak-topics`, { headers: { Authorization: `Bearer ${tokenB}` } }),
      fetch(`${ctx.baseUrl}/flashcards`, { headers: { Authorization: `Bearer ${tokenB}` } }),
      fetch(`${ctx.baseUrl}/conversations`, { headers: { Authorization: `Bearer ${tokenB}` } }),
      fetch(`${ctx.baseUrl}/conversations/${chat1Json.conversation.id}`, {
        headers: { Authorization: `Bearer ${tokenB}` },
      }),
      fetch(`${ctx.baseUrl}/flashcards/${fcJson.flashcards[0].id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${tokenB}` },
      }),
    ]);
    assert.equal(((await quizHistB.json()) as { history: unknown[] }).history.length, 0);
    assert.equal(((await weakB.json()) as { weak_topics: unknown[] }).weak_topics.length, 0);
    assert.equal(((await fcB.json()) as { flashcards: unknown[] }).flashcards.length, 0);
    assert.equal(((await convB.json()) as { conversations: unknown[] }).conversations.length, 0);
    assert.equal(stealConvB.status, 404);
    assert.equal(stealFcB.status, 404);

    // 9. Document deletion removes vectors & chunks cleanly
    const delDoc = await fetch(`${ctx.baseUrl}/documents/${tcpDoc.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.equal(delDoc.status, 200);

    const afterDelChat = await fetch(`${ctx.baseUrl}/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({ message: 'What is TCP congestion control?', mode: 'all' }),
    });
    const afterDelJson = (await afterDelChat.json()) as {
      assistantMessage: { content: string };
    };
    assert.equal(afterDelJson.assistantMessage.content, NOT_FOUND_RESPONSE);
  } finally {
    await ctx.close();
  }

  // 10. Database persistence check across restart & index rebuild
  const reopenedCtx = await startTestApp(dbPath);
  try {
    const loginAgain = await fetch(`${reopenedCtx.baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'alice@uni.edu', password: 'password123' }),
    });
    assert.equal(loginAgain.status, 200);
    const token = ((await loginAgain.json()) as { access_token: string }).access_token;

    const docsRes = await fetch(`${reopenedCtx.baseUrl}/documents`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const docsData = (await docsRes.json()) as { documents: Array<{ filename: string }> };
    assert.equal(docsData.documents.length, 1);
    assert.equal(docsData.documents[0].filename, 'os_notes.pdf');

    // Verify vector index reconstruction works cleanly from DB chunks
    const rebuiltCount = await reopenedCtx.vectorStore.rebuildUserIndex(
      1,
      reopenedCtx.embeddings,
    );
    assert.equal(rebuiltCount, 1);
  } finally {
    await reopenedCtx.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Forgot password and reset password flow updates credentials securely', async () => {
  const ctx = await startTestApp(':memory:');
  try {
    const reg = await fetch(`${ctx.baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Reset Tester',
        email: 'reset@uni.edu',
        password: 'oldpassword1',
      }),
    });
    assert.equal(reg.status, 201);

    // Unknown email returns null code and generic message
    const unknownReq = await fetch(`${ctx.baseUrl}/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'nobody@uni.edu' }),
    });
    assert.equal(unknownReq.status, 200);
    const unknownData = (await unknownReq.json()) as { reset_code: string | null };
    assert.equal(unknownData.reset_code, null);

    // Known email receives reset verification code
    const reqReset = await fetch(`${ctx.baseUrl}/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'reset@uni.edu' }),
    });
    assert.equal(reqReset.status, 200);
    const reqData = (await reqReset.json()) as { reset_code: string | null };
    assert.ok(reqData.reset_code && reqData.reset_code.length === 8);

    // Wrong verification code fails
    const badReset = await fetch(`${ctx.baseUrl}/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'reset@uni.edu',
        code: '00000000',
        new_password: 'newpassword2',
      }),
    });
    assert.equal(badReset.status, 400);

    // Valid code resets password
    const goodReset = await fetch(`${ctx.baseUrl}/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'reset@uni.edu',
        code: reqData.reset_code,
        new_password: 'newpassword2',
      }),
    });
    assert.equal(goodReset.status, 200);

    // Reusing the same code is rejected
    const reuseReset = await fetch(`${ctx.baseUrl}/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'reset@uni.edu',
        code: reqData.reset_code,
        new_password: 'anotherpassword3',
      }),
    });
    assert.equal(reuseReset.status, 400);

    // Old password rejected, new password succeeds
    const oldLogin = await fetch(`${ctx.baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'reset@uni.edu', password: 'oldpassword1' }),
    });
    assert.equal(oldLogin.status, 401);

    const newLogin = await fetch(`${ctx.baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'reset@uni.edu', password: 'newpassword2' }),
    });
    assert.equal(newLogin.status, 200);
  } finally {
    await ctx.close();
  }
});

test('Mind maps, exam deadlines, everyday learning streaks, and cross-user isolation', async () => {
  const validatedMap = validateMindMapJson({
    centralTopic: 'Transport Layer',
    branches: [
      {
        label: 'TCP',
        summary: 'Reliable connection-oriented delivery',
        sourceRef: 'networking.pdf, p. 1',
        children: [{ label: '3-Way Handshake', detail: 'SYN, SYN-ACK, ACK' }],
      },
    ],
  });
  assert.equal(validatedMap.centralTopic, 'Transport Layer');
  assert.equal(validatedMap.branches.length, 1);

  const ctx = await startTestApp(':memory:');
  try {
    const regA = await fetch(`${ctx.baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Elena', email: 'elena@uni.edu', password: 'password123' }),
    });
    const tokenA = ((await regA.json()) as { access_token: string }).access_token;

    const regB = await fetch(`${ctx.baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Marcus', email: 'marcus@uni.edu', password: 'password123' }),
    });
    const tokenB = ((await regB.json()) as { access_token: string }).access_token;

    // Upload a PDF for Elena
    const pdfBuf = buildTestPdfBuffer([
      'TCP congestion control uses slow start and congestion avoidance windows to prevent network overload.',
    ]);
    const form = new FormData();
    form.append('files', new Blob([new Uint8Array(pdfBuf)], { type: 'application/pdf' }), 'networks.pdf');
    const upRes = await fetch(`${ctx.baseUrl}/documents/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
      body: form,
    });
    const docId = ((await upRes.json()) as { documents: Array<{ id: number }> }).documents[0].id;

    // 1. Mind Maps
    const genMapRes = await fetch(`${ctx.baseUrl}/mind-maps/generate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({ document_id: docId, topic: 'TCP Congestion' }),
    });
    assert.equal(genMapRes.status, 201);
    const mapJson = (await genMapRes.json()) as {
      mind_map: { id: number; tree: { centralTopic: string; branches: unknown[] } };
    };
    assert.equal(mapJson.mind_map.tree.centralTopic, 'TCP Congestion');
    assert.equal(mapJson.mind_map.tree.branches.length, 2);

    const listMapsA = await fetch(`${ctx.baseUrl}/mind-maps`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.equal(((await listMapsA.json()) as { mind_maps: unknown[] }).mind_maps.length, 1);

    const stealMapB = await fetch(`${ctx.baseUrl}/mind-maps/${mapJson.mind_map.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    assert.equal(stealMapB.status, 404);

    // 2. Exam Deadlines
    const createExamRes = await fetch(`${ctx.baseUrl}/exams`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({
        title: 'Networks Midterm',
        subject: 'TCP Congestion',
        exam_date: '2026-12-15',
        today: '2026-12-08',
        priority: 'high',
        document_id: docId,
        notes: 'Focus on sliding windows',
      }),
    });
    assert.equal(createExamRes.status, 201);
    const createdExam = ((await createExamRes.json()) as {
      exam: { id: number; days_remaining: number; status: string };
    }).exam;
    assert.equal(createdExam.days_remaining, 7);
    assert.equal(createdExam.status, 'upcoming');

    const patchExamRes = await fetch(`${ctx.baseUrl}/exams/${createdExam.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({ status: 'completed', today: '2026-12-08' }),
    });
    assert.equal(patchExamRes.status, 200);
    assert.equal(((await patchExamRes.json()) as { exam: { status: string } }).exam.status, 'completed');

    const stealExamB = await fetch(`${ctx.baseUrl}/exams/${createdExam.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    assert.equal(stealExamB.status, 404);

    // 3. Everyday Learning (tasks, study log, multi-day streak)
    const addTaskRes = await fetch(`${ctx.baseUrl}/daily-learning/tasks`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({
        title: 'Review TCP slow start',
        target_minutes: 25,
        study_date: '2026-12-08',
      }),
    });
    assert.equal(addTaskRes.status, 201);
    const taskId = ((await addTaskRes.json()) as { task: { id: number } }).task.id;

    const completeTaskRes = await fetch(`${ctx.baseUrl}/daily-learning/tasks/${taskId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({ completed: true }),
    });
    assert.equal(completeTaskRes.status, 200);

    // Log yesterday and today to build a 2-day streak
    await fetch(`${ctx.baseUrl}/daily-learning/log`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({ minutes: 20, study_date: '2026-12-07' }),
    });
    await fetch(`${ctx.baseUrl}/daily-learning/log`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({ minutes: 15, study_date: '2026-12-08' }),
    });

    const dailyRes = await fetch(`${ctx.baseUrl}/daily-learning?date=2026-12-08`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.equal(dailyRes.status, 200);
    const dailyJson = (await dailyRes.json()) as {
      minutes_studied: number;
      tasks: Array<{ completed: boolean }>;
      streak: { current_streak: number; longest_streak: number; total_active_days: number };
      weekly_activity: unknown[];
    };
    assert.equal(dailyJson.minutes_studied, 15);
    assert.equal(dailyJson.tasks.length, 1);
    assert.equal(dailyJson.tasks[0].completed, true);
    assert.equal(dailyJson.streak.current_streak, 2);
    assert.equal(dailyJson.streak.longest_streak, 2);
    assert.equal(dailyJson.weekly_activity.length, 7);

    const stealTaskB = await fetch(`${ctx.baseUrl}/daily-learning/tasks/${taskId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    assert.equal(stealTaskB.status, 404);

    // Dashboard progress integrates daily learning
    const progressRes = await fetch(`${ctx.baseUrl}/analytics/progress?today=2026-12-08`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.equal(progressRes.status, 200);
    const progressJson = (await progressRes.json()) as {
      daily_learning: { minutes_studied: number; current_streak: number; completed_tasks: number };
    };
    assert.equal(progressJson.daily_learning.minutes_studied, 15);
    assert.equal(progressJson.daily_learning.current_streak, 2);
    assert.equal(progressJson.daily_learning.completed_tasks, 1);
  } finally {
    await ctx.close();
  }
});

