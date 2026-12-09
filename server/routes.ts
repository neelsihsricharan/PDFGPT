import crypto from 'node:crypto';
import express from 'express';
import multer from 'multer';
import {
  clearSessionCookie,
  createAuthMiddleware,
  hashPassword,
  parseCookies,
  SESSION_COOKIE_NAME,
  setSessionCookie,
  signAccessToken,
  verifyAccessToken,
  verifyPassword,
  type AuthenticatedRequest,
} from './auth.ts';
import type {
  AppDatabase,
  ConversationRow,
  DailyStudyLogRow,
  DailyStudyTaskRow,
  DocumentRow,
  ExamDeadlineRow,
  FlashcardRow,
  MessageRow,
  MindMapRow,
  PasswordResetTokenRow,
  QuizResultRow,
  UserRow,
  WeakTopicRow,
} from './db.ts';
import type { EmbeddingService, VectorStore } from './embeddings.ts';
import type { LLMClient } from './llm.ts';
import {
  createFlashcardsFromNotes,
  createMindMapFromNotes,
  createQuizFromNotes,
  deleteUserDocument,
  executeRagChat,
  gradeAndPersistQuiz,
  ingestPdfDocument,
  type QuizSubmissionItem,
} from './rag.ts';

const MAX_PDF_BYTES = 20 * 1024 * 1024; // 20 MB per PDF
const MAX_UPLOAD_FILES = 25;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_PDF_BYTES,
    files: MAX_UPLOAD_FILES,
  },
  fileFilter: (_req, file, cb) => {
    const isPdf =
      file.mimetype === 'application/pdf' ||
      file.originalname.toLowerCase().endsWith('.pdf');
    if (!isPdf) {
      cb(new Error('Only PDF files (.pdf) are supported.'));
      return;
    }
    cb(null, true);
  },
});

function validateEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function hashResetCode(code: string): string {
  return crypto.createHash('sha256').update(code.trim().toUpperCase()).digest('hex');
}

function isValidIsoDate(val: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(val)) return false;
  const parsed = Date.parse(`${val}T00:00:00Z`);
  return Number.isFinite(parsed) && new Date(parsed).toISOString().slice(0, 10) === val;
}

function getTodayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function diffDaysIso(targetDate: string, baseDate: string): number {
  const a = Date.parse(`${targetDate}T00:00:00Z`);
  const b = Date.parse(`${baseDate}T00:00:00Z`);
  return Math.round((a - b) / (24 * 60 * 60 * 1000));
}

function addDaysIso(isoDate: string, delta: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

function computeStreaks(activeDates: Set<string>, referenceDate: string): {
  current_streak: number;
  longest_streak: number;
} {
  if (activeDates.size === 0) {
    return { current_streak: 0, longest_streak: 0 };
  }

  let currentStreak = 0;
  let cursor = activeDates.has(referenceDate) ? referenceDate : addDaysIso(referenceDate, -1);
  while (activeDates.has(cursor)) {
    currentStreak += 1;
    cursor = addDaysIso(cursor, -1);
  }

  const sorted = Array.from(activeDates).sort();
  let longest = 0;
  let run = 0;
  let prev: string | null = null;
  for (const d of sorted) {
    if (prev && diffDaysIso(d, prev) === 1) {
      run += 1;
    } else {
      run = 1;
    }
    if (run > longest) longest = run;
    prev = d;
  }

  return { current_streak: currentStreak, longest_streak: longest };
}

export function createApiRouter(deps: {
  db: AppDatabase;
  embeddings: EmbeddingService;
  vectorStore: VectorStore;
  llm: LLMClient;
}): express.Router {
  const { db, embeddings, vectorStore, llm } = deps;
  const router = express.Router();
  const requireAuth = createAuthMiddleware(db);

  router.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  // Health Check
  router.get('/health', (_req, res) => {
    const hasGroq = Boolean(process.env.GROQ_API_KEY?.trim());
    const hasGemini =
      Boolean(process.env.GEMINI_API_KEY?.trim()) &&
      process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY';
    res.json({
      status: 'ok',
      database: 'sqlite',
      llm_provider: hasGroq ? 'groq' : hasGemini ? 'gemini' : 'unconfigured',
    });
  });

  // --- AUTHENTICATION ---
  router.get('/auth/session', (req, res) => {
    const cookies = parseCookies(req.headers.cookie);
    const token = cookies[SESSION_COOKIE_NAME];
    if (!token) {
      res.json({ authenticated: false, user: null });
      return;
    }
    try {
      const payload = verifyAccessToken(token);
      const user = db.sqlite
        .prepare('SELECT id, name, email, created_at FROM users WHERE id = ?')
        .get(payload.sub);
      if (!user) {
        res.json({ authenticated: false, user: null });
        return;
      }
      res.json({ authenticated: true, user });
    } catch {
      res.json({ authenticated: false, user: null });
    }
  });

  router.post('/auth/register', (req, res) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const email =
      typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (name.length < 2) {
      res.status(400).json({ detail: 'Name must be at least 2 characters.' });
      return;
    }
    if (!validateEmail(email)) {
      res.status(400).json({ detail: 'Please provide a valid email address.' });
      return;
    }
    if (password.length < 6) {
      res.status(400).json({ detail: 'Password must be at least 6 characters.' });
      return;
    }

    const existing = db.sqlite
      .prepare('SELECT id FROM users WHERE email = ?')
      .get(email);
    if (existing) {
      res.status(409).json({ detail: 'An account with this email already exists.' });
      return;
    }

    const passwordHash = hashPassword(password);
    const insertRes = db.sqlite
      .prepare('INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)')
      .run(name, email, passwordHash);

    const user = db.sqlite
      .prepare('SELECT id, name, email, created_at FROM users WHERE id = ?')
      .get(Number(insertRes.lastInsertRowid)) as Pick<
      UserRow,
      'id' | 'name' | 'email' | 'created_at'
    >;

    const token = signAccessToken(user);
    setSessionCookie(req, res, token);
    res.status(201).json({ access_token: token, token_type: 'bearer', user });
  });

  router.post('/auth/login', (req, res) => {
    const email =
      typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!email || !password) {
      res.status(400).json({ detail: 'Email and password are required.' });
      return;
    }

    const user = db.sqlite
      .prepare('SELECT * FROM users WHERE email = ?')
      .get(email) as UserRow | undefined;

    if (!user || !verifyPassword(password, user.password_hash)) {
      res.status(401).json({ detail: 'Invalid email or password.' });
      return;
    }

    const token = signAccessToken(user);
    setSessionCookie(req, res, token);
    res.json({
      access_token: token,
      token_type: 'bearer',
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        created_at: user.created_at,
      },
    });
  });

  router.post('/auth/logout', (req, res) => {
    clearSessionCookie(req, res);
    res.json({ message: 'Logged out successfully.' });
  });

  router.post('/auth/forgot-password', (req, res) => {
    const email =
      typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';

    if (!validateEmail(email)) {
      res.status(400).json({ detail: 'Please provide a valid email address.' });
      return;
    }

    const user = db.sqlite
      .prepare('SELECT id, name, email FROM users WHERE email = ?')
      .get(email) as Pick<UserRow, 'id' | 'name' | 'email'> | undefined;

    if (!user) {
      res.json({
        message: 'If an account with that email exists, a reset verification code has been prepared.',
        reset_code: null,
        expires_in_minutes: 15,
      });
      return;
    }

    const rawCode = crypto.randomBytes(4).toString('hex').toUpperCase();
    const tokenHash = hashResetCode(rawCode);
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();

    db.sqlite.exec('BEGIN IMMEDIATE');
    try {
      db.sqlite
        .prepare(
          "UPDATE password_reset_tokens SET used_at = datetime('now') WHERE user_id = ? AND used_at IS NULL",
        )
        .run(user.id);
      db.sqlite
        .prepare(
          'INSERT INTO password_reset_tokens (user_id, token_hash, expires_at) VALUES (?, ?, ?)',
        )
        .run(user.id, tokenHash, expiresAt);
      db.sqlite.exec('COMMIT');
    } catch (err) {
      db.sqlite.exec('ROLLBACK');
      throw err;
    }

    res.json({
      message: 'If an account with that email exists, a reset verification code has been prepared.',
      reset_code: rawCode,
      expires_in_minutes: 15,
    });
  });

  router.post('/auth/reset-password', (req, res) => {
    const email =
      typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const code = typeof req.body?.code === 'string' ? req.body.code.trim().toUpperCase() : '';
    const newPassword = typeof req.body?.new_password === 'string' ? req.body.new_password : '';

    if (!validateEmail(email)) {
      res.status(400).json({ detail: 'Please provide a valid email address.' });
      return;
    }
    if (!code) {
      res.status(400).json({ detail: 'Verification code is required.' });
      return;
    }
    if (newPassword.length < 6) {
      res.status(400).json({ detail: 'New password must be at least 6 characters.' });
      return;
    }

    const user = db.sqlite
      .prepare('SELECT id, email FROM users WHERE email = ?')
      .get(email) as Pick<UserRow, 'id' | 'email'> | undefined;

    if (!user) {
      res.status(400).json({ detail: 'Invalid or expired verification code.' });
      return;
    }

    const tokenRow = db.sqlite
      .prepare(
        `SELECT * FROM password_reset_tokens
         WHERE user_id = ? AND used_at IS NULL
         ORDER BY id DESC LIMIT 1`,
      )
      .get(user.id) as PasswordResetTokenRow | undefined;

    if (!tokenRow) {
      res.status(400).json({ detail: 'No active password reset code found. Request a new one.' });
      return;
    }

    if (Date.parse(tokenRow.expires_at) <= Date.now()) {
      db.sqlite
        .prepare("UPDATE password_reset_tokens SET used_at = datetime('now') WHERE id = ?")
        .run(tokenRow.id);
      res.status(400).json({ detail: 'Verification code has expired. Please request a new one.' });
      return;
    }

    if (tokenRow.attempts >= 5) {
      db.sqlite
        .prepare("UPDATE password_reset_tokens SET used_at = datetime('now') WHERE id = ?")
        .run(tokenRow.id);
      res
        .status(429)
        .json({ detail: 'Too many invalid attempts. Please request a new reset code.' });
      return;
    }

    const providedHash = hashResetCode(code);
    const a = Buffer.from(providedHash, 'hex');
    const b = Buffer.from(tokenRow.token_hash, 'hex');
    const isMatch = a.length === b.length && crypto.timingSafeEqual(a, b);

    if (!isMatch) {
      const nextAttempts = tokenRow.attempts + 1;
      db.sqlite
        .prepare(
          `UPDATE password_reset_tokens
           SET attempts = ?, used_at = CASE WHEN ? >= 5 THEN datetime('now') ELSE NULL END
           WHERE id = ?`,
        )
        .run(nextAttempts, nextAttempts, tokenRow.id);
      res.status(400).json({ detail: 'Invalid verification code. Please check and try again.' });
      return;
    }

    const newHash = hashPassword(newPassword);
    db.sqlite.exec('BEGIN IMMEDIATE');
    try {
      db.sqlite.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(newHash, user.id);
      db.sqlite
        .prepare("UPDATE password_reset_tokens SET used_at = datetime('now') WHERE id = ?")
        .run(tokenRow.id);
      db.sqlite.exec('COMMIT');
    } catch (err) {
      db.sqlite.exec('ROLLBACK');
      throw err;
    }

    clearSessionCookie(req, res);
    res.json({ message: 'Password updated successfully. You can now sign in.' });
  });

  router.get('/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = db.sqlite
      .prepare('SELECT id, name, email, created_at FROM users WHERE id = ?')
      .get(req.user!.sub);
    res.json({ user });
  });

  // --- DOCUMENTS ---
  router.post(
    '/documents/upload',
    requireAuth,
    (req, res, next) => {
      upload.array('files', MAX_UPLOAD_FILES)(req, res, (err) => {
        if (err) {
          const multerCode = (err as { code?: string })?.code;
          const detail =
            multerCode === 'LIMIT_FILE_SIZE'
              ? 'One or more PDFs exceed the 20 MB per-file limit.'
              : multerCode === 'LIMIT_FILE_COUNT'
                ? `You can upload up to ${MAX_UPLOAD_FILES} PDFs per request.`
                : err.message || 'File upload validation failed.';
          res.status(400).json({ detail });
          return;
        }
        next();
      });
    },
    async (req: AuthenticatedRequest, res) => {
      const files = req.files as Express.Multer.File[] | undefined;
      if (!files || files.length === 0) {
        res.status(400).json({ detail: 'Please attach at least one PDF file.' });
        return;
      }

      const uploaded: DocumentRow[] = [];
      const errors: Array<{ filename: string; error: string }> = [];

      for (const file of files) {
        try {
          const doc = await ingestPdfDocument(
            db,
            embeddings,
            vectorStore,
            req.user!.sub,
            file.originalname,
            file.size,
            file.buffer,
          );
          uploaded.push(doc);
        } catch (err) {
          errors.push({
            filename: file.originalname,
            error: err instanceof Error ? err.message : 'Processing failed',
          });
        }
      }

      if (uploaded.length === 0 && errors.length > 0) {
        res.status(400).json({ detail: errors[0].error, errors });
        return;
      }

      res.status(201).json({ documents: uploaded, errors });
    },
  );

  router.get('/documents', requireAuth, (req: AuthenticatedRequest, res) => {
    const search = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));
    const offset = (page - 1) * limit;

    const whereClause = search
      ? 'WHERE user_id = ? AND LOWER(filename) LIKE ?'
      : 'WHERE user_id = ?';
    const params = search ? [req.user!.sub, `%${search.toLowerCase()}%`] : [req.user!.sub];

    const totalRow = db.sqlite
      .prepare(`SELECT COUNT(*) AS total FROM documents ${whereClause}`)
      .get(...params) as { total: number };

    const docs = db.sqlite
      .prepare(
        `SELECT d.*,
          (SELECT COUNT(*) FROM document_chunks dc WHERE dc.document_id = d.id) AS chunk_count
         FROM documents d
         ${whereClause}
         ORDER BY d.id DESC
         LIMIT ? OFFSET ?`,
      )
      .all(...params, limit, offset);

    res.json({ documents: docs, total: totalRow.total, page, limit });
  });

  router.delete('/documents/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const docId = Number(req.params.id);
    if (!Number.isInteger(docId) || docId <= 0) {
      res.status(400).json({ detail: 'Invalid document ID.' });
      return;
    }

    const deleted = deleteUserDocument(db, vectorStore, req.user!.sub, docId);
    if (!deleted) {
      res.status(404).json({ detail: 'Document not found.' });
      return;
    }
    res.json({ deleted: true, id: docId });
  });

  // --- CHAT & CONVERSATIONS ---
  router.post('/chat', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const message = typeof req.body?.message === 'string' ? req.body.message : '';
      const mode = req.body?.mode === 'document' ? 'document' : 'all';
      const documentId =
        req.body?.document_id !== undefined && req.body?.document_id !== null
          ? Number(req.body.document_id)
          : undefined;
      const conversationId =
        req.body?.conversation_id !== undefined && req.body?.conversation_id !== null
          ? Number(req.body.conversation_id)
          : undefined;

      const result = await executeRagChat(db, embeddings, vectorStore, llm, req.user!.sub, {
        message,
        mode,
        documentId,
        conversationId,
      });

      res.json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Chat processing failed.';
      const status = msg.includes('not found') ? 404 : 400;
      res.status(status).json({ detail: msg });
    }
  });

  router.get('/conversations', requireAuth, (req: AuthenticatedRequest, res) => {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 30));
    const offset = (page - 1) * limit;

    const totalRow = db.sqlite
      .prepare('SELECT COUNT(*) AS total FROM conversations WHERE user_id = ?')
      .get(req.user!.sub) as { total: number };

    const conversations = db.sqlite
      .prepare(
        `SELECT c.*,
          (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id) AS message_count
         FROM conversations c
         WHERE c.user_id = ?
         ORDER BY c.updated_at DESC, c.id DESC
         LIMIT ? OFFSET ?`,
      )
      .all(req.user!.sub, limit, offset);

    res.json({ conversations, total: totalRow.total, page, limit });
  });

  router.get('/conversations/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const convId = Number(req.params.id);
    if (!Number.isInteger(convId) || convId <= 0) {
      res.status(400).json({ detail: 'Invalid conversation ID.' });
      return;
    }

    const conversation = db.sqlite
      .prepare('SELECT * FROM conversations WHERE id = ? AND user_id = ?')
      .get(convId, req.user!.sub) as unknown as ConversationRow | undefined;

    if (!conversation) {
      res.status(404).json({ detail: 'Conversation not found.' });
      return;
    }

    const messages = db.sqlite
      .prepare('SELECT * FROM messages WHERE conversation_id = ? ORDER BY id ASC')
      .all(convId) as unknown as MessageRow[];

    res.json({
      conversation,
      messages: messages.map((m) => ({
        ...m,
        sources: m.sources_json ? JSON.parse(m.sources_json) : [],
      })),
    });
  });

  router.delete('/conversations/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const convId = Number(req.params.id);
    const existing = db.sqlite
      .prepare('SELECT id FROM conversations WHERE id = ? AND user_id = ?')
      .get(convId, req.user!.sub);

    if (!existing) {
      res.status(404).json({ detail: 'Conversation not found.' });
      return;
    }

    db.sqlite
      .prepare('DELETE FROM conversations WHERE id = ? AND user_id = ?')
      .run(convId, req.user!.sub);
    res.json({ deleted: true, id: convId });
  });

  // --- FLASHCARDS ---
  router.post('/flashcards/generate', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const documentId =
        req.body?.document_id !== undefined && req.body?.document_id !== null
          ? Number(req.body.document_id)
          : undefined;
      const count = req.body?.count ? Number(req.body.count) : 6;

      const flashcards = await createFlashcardsFromNotes(db, llm, req.user!.sub, {
        documentId,
        count,
      });

      res.status(201).json({ flashcards });
    } catch (err) {
      res.status(400).json({
        detail: err instanceof Error ? err.message : 'Unable to generate flashcards.',
      });
    }
  });

  router.get('/flashcards', requireAuth, (req: AuthenticatedRequest, res) => {
    const statusFilter = typeof req.query.status === 'string' ? req.query.status : '';
    const documentId = req.query.document_id ? Number(req.query.document_id) : undefined;

    let sql = `SELECT f.*, d.filename AS document_filename
               FROM flashcards f
               LEFT JOIN documents d ON d.id = f.document_id
               WHERE f.user_id = ?`;
    const params: Array<string | number> = [req.user!.sub];

    if (['unreviewed', 'known', 'needs_revision'].includes(statusFilter)) {
      sql += ' AND f.status = ?';
      params.push(statusFilter);
    }
    if (documentId && Number.isInteger(documentId)) {
      sql += ' AND f.document_id = ?';
      params.push(documentId);
    }

    sql += ' ORDER BY f.id DESC';
    const flashcards = db.sqlite.prepare(sql).all(...params) as unknown as FlashcardRow[];
    res.json({ flashcards });
  });

  router.patch('/flashcards/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const cardId = Number(req.params.id);
    const status = typeof req.body?.status === 'string' ? req.body.status : '';
    if (!['unreviewed', 'known', 'needs_revision'].includes(status)) {
      res.status(400).json({ detail: 'Invalid flashcard status.' });
      return;
    }

    const existing = db.sqlite
      .prepare('SELECT id FROM flashcards WHERE id = ? AND user_id = ?')
      .get(cardId, req.user!.sub);
    if (!existing) {
      res.status(404).json({ detail: 'Flashcard not found.' });
      return;
    }

    db.sqlite
      .prepare('UPDATE flashcards SET status = ? WHERE id = ? AND user_id = ?')
      .run(status, cardId, req.user!.sub);
    const updated = db.sqlite
      .prepare('SELECT * FROM flashcards WHERE id = ?')
      .get(cardId);
    res.json({ flashcard: updated });
  });

  router.delete('/flashcards/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const cardId = Number(req.params.id);
    const existing = db.sqlite
      .prepare('SELECT id FROM flashcards WHERE id = ? AND user_id = ?')
      .get(cardId, req.user!.sub);

    if (!existing) {
      res.status(404).json({ detail: 'Flashcard not found.' });
      return;
    }

    db.sqlite
      .prepare('DELETE FROM flashcards WHERE id = ? AND user_id = ?')
      .run(cardId, req.user!.sub);
    res.json({ deleted: true, id: cardId });
  });

  // --- QUIZZES ---
  router.post('/quiz/generate', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const documentId =
        req.body?.document_id !== undefined && req.body?.document_id !== null
          ? Number(req.body.document_id)
          : undefined;
      const count = req.body?.count ? Number(req.body.count) : 5;
      const topicHint = typeof req.body?.topic === 'string' ? req.body.topic.trim() : undefined;

      const questions = await createQuizFromNotes(db, embeddings, vectorStore, llm, req.user!.sub, {
        documentId,
        count,
        topicHint,
      });
      res.json({ questions });
    } catch (err) {
      res.status(400).json({
        detail: err instanceof Error ? err.message : 'Unable to generate quiz.',
      });
    }
  });

  router.post('/quiz/submit', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const documentId =
        req.body?.document_id !== undefined && req.body?.document_id !== null
          ? Number(req.body.document_id)
          : undefined;
      const items = req.body?.items as QuizSubmissionItem[];

      const result = await gradeAndPersistQuiz(
        db,
        embeddings,
        vectorStore,
        llm,
        req.user!.sub,
        { documentId, items },
      );

      res.status(201).json(result);
    } catch (err) {
      res.status(400).json({
        detail: err instanceof Error ? err.message : 'Quiz submission failed.',
      });
    }
  });

  router.get('/quiz/history', requireAuth, (req: AuthenticatedRequest, res) => {
    const results = db.sqlite
      .prepare(
        `SELECT qr.*, d.filename AS document_filename
         FROM quiz_results qr
         LEFT JOIN documents d ON d.id = qr.document_id
         WHERE qr.user_id = ?
         ORDER BY qr.id DESC`,
      )
      .all(req.user!.sub) as unknown as QuizResultRow[];

    res.json({
      history: results.map((r) => ({
        ...r,
        details: r.details_json ? JSON.parse(r.details_json) : [],
      })),
    });
  });

  // --- ANALYTICS ---
  router.get('/analytics/weak-topics', requireAuth, (req: AuthenticatedRequest, res) => {
    const topics = db.sqlite
      .prepare(
        'SELECT * FROM weak_topics WHERE user_id = ? ORDER BY accuracy ASC, total_attempts DESC',
      )
      .all(req.user!.sub) as unknown as WeakTopicRow[];

    const weakTopics = topics.filter((t) => t.accuracy < 75);
    const strongTopics = topics.filter((t) => t.accuracy >= 75);

    const recommendations = weakTopics.map((t) => ({
      topic: t.topic,
      accuracy: t.accuracy,
      recommendation:
        t.accuracy < 50
          ? `High priority: Re-read your workshop notes on ${t.topic}, generate targeted flashcards, and retake a short quiz.`
          : `Moderate priority: Review missed questions on ${t.topic} and ask the AI Study Partner to explain tricky concepts simply.`,
    }));

    res.json({
      all_topics: topics,
      weak_topics: weakTopics,
      strong_topics: strongTopics,
      recommendations,
    });
  });

  router.get('/analytics/progress', requireAuth, (req: AuthenticatedRequest, res) => {
    const userId = req.user!.sub;

    const docCount = (
      db.sqlite
        .prepare("SELECT COUNT(*) AS count FROM documents WHERE user_id = ? AND processing_status = 'ready'")
        .get(userId) as { count: number }
    ).count;

    const questionCount = (
      db.sqlite
        .prepare(
          `SELECT COUNT(*) AS count FROM messages m
           JOIN conversations c ON c.id = m.conversation_id
           WHERE c.user_id = ? AND m.role = 'user'`,
        )
        .get(userId) as { count: number }
    ).count;

    const flashcardCounts = db.sqlite
      .prepare(
        `SELECT
           COUNT(*) AS total,
           SUM(CASE WHEN status = 'known' THEN 1 ELSE 0 END) AS known,
           SUM(CASE WHEN status = 'needs_revision' THEN 1 ELSE 0 END) AS needs_revision
         FROM flashcards WHERE user_id = ?`,
      )
      .get(userId) as { total: number; known: number | null; needs_revision: number | null };

    const quizSummary = db.sqlite
      .prepare(
        `SELECT
           COUNT(*) AS total_quizzes,
           SUM(score) AS total_correct,
           SUM(total_questions) AS total_questions
         FROM quiz_results WHERE user_id = ?`,
      )
      .get(userId) as {
      total_quizzes: number;
      total_correct: number | null;
      total_questions: number | null;
    };

    const avgAccuracy =
      quizSummary.total_questions && quizSummary.total_questions > 0
        ? Math.round(((quizSummary.total_correct ?? 0) / quizSummary.total_questions) * 1000) / 10
        : null;

    const recentDocuments = db.sqlite
      .prepare('SELECT * FROM documents WHERE user_id = ? ORDER BY id DESC LIMIT 5')
      .all(userId);

    const recentConversations = db.sqlite
      .prepare('SELECT * FROM conversations WHERE user_id = ? ORDER BY updated_at DESC, id DESC LIMIT 5')
      .all(userId);

    const weakTopics = db.sqlite
      .prepare(
        'SELECT * FROM weak_topics WHERE user_id = ? AND accuracy < 75 ORDER BY accuracy ASC LIMIT 5',
      )
      .all(userId);

    const todayStr =
      typeof req.query.today === 'string' && isValidIsoDate(req.query.today)
        ? req.query.today
        : getTodayIsoDate();

    const upcomingExamsRaw = db.sqlite
      .prepare(
        `SELECT e.*, d.filename AS document_filename
         FROM exam_deadlines e
         LEFT JOIN documents d ON d.id = e.document_id
         WHERE e.user_id = ? AND e.status = 'upcoming'
         ORDER BY e.exam_date ASC, e.id DESC
         LIMIT 4`,
      )
      .all(userId) as unknown as ExamDeadlineRow[];

    const upcomingExams = upcomingExamsRaw.map((e) => ({
      ...e,
      days_remaining: diffDaysIso(e.exam_date, todayStr),
    }));

    const todayLog = db.sqlite
      .prepare('SELECT minutes_studied FROM daily_study_logs WHERE user_id = ? AND study_date = ?')
      .get(userId, todayStr) as { minutes_studied: number } | undefined;

    const todayTaskStats = db.sqlite
      .prepare(
        `SELECT COUNT(*) AS total,
                SUM(CASE WHEN completed = 1 THEN 1 ELSE 0 END) AS done
         FROM daily_study_tasks
         WHERE user_id = ? AND study_date = ?`,
      )
      .get(userId, todayStr) as { total: number; done: number | null };

    const activeDateRows = db.sqlite
      .prepare(
        `SELECT DISTINCT study_date FROM (
           SELECT study_date FROM daily_study_logs WHERE user_id = ? AND minutes_studied > 0
           UNION
           SELECT study_date FROM daily_study_tasks WHERE user_id = ? AND completed = 1
         )`,
      )
      .all(userId, userId) as Array<{ study_date: string }>;
    const streaks = computeStreaks(
      new Set(activeDateRows.map((r) => r.study_date)),
      todayStr,
    );

    res.json({
      totals: {
        documents: docCount,
        questions_asked: questionCount,
        flashcards: flashcardCounts.total,
        flashcards_known: flashcardCounts.known ?? 0,
        flashcards_revision: flashcardCounts.needs_revision ?? 0,
        quizzes_taken: quizSummary.total_quizzes,
        average_quiz_accuracy: avgAccuracy,
      },
      recent_documents: recentDocuments,
      recent_conversations: recentConversations,
      weak_topics: weakTopics,
      upcoming_exams: upcomingExams,
      daily_learning: {
        study_date: todayStr,
        minutes_studied: todayLog?.minutes_studied ?? 0,
        daily_goal_minutes: 30,
        completed_tasks: todayTaskStats.done ?? 0,
        total_tasks: todayTaskStats.total,
        current_streak: streaks.current_streak,
      },
    });
  });

  // --- MIND MAPS ---
  router.post('/mind-maps/generate', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const documentId =
        req.body?.document_id !== undefined && req.body?.document_id !== null
          ? Number(req.body.document_id)
          : undefined;
      const topicHint = typeof req.body?.topic === 'string' ? req.body.topic.trim() : undefined;

      const { mindMap, tree } = await createMindMapFromNotes(
        db,
        embeddings,
        vectorStore,
        llm,
        req.user!.sub,
        { documentId, topicHint },
      );
      res.status(201).json({
        mind_map: {
          ...mindMap,
          tree,
        },
      });
    } catch (err) {
      res.status(400).json({
        detail: err instanceof Error ? err.message : 'Unable to generate mind map.',
      });
    }
  });

  router.get('/mind-maps', requireAuth, (req: AuthenticatedRequest, res) => {
    const rows = db.sqlite
      .prepare(
        `SELECT m.*, d.filename AS document_filename
         FROM mind_maps m
         LEFT JOIN documents d ON d.id = m.document_id
         WHERE m.user_id = ?
         ORDER BY m.id DESC`,
      )
      .all(req.user!.sub) as unknown as MindMapRow[];

    res.json({
      mind_maps: rows.map((row) => ({
        ...row,
        tree: JSON.parse(row.tree_json),
      })),
    });
  });

  router.delete('/mind-maps/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const mapId = Number(req.params.id);
    const existing = db.sqlite
      .prepare('SELECT id FROM mind_maps WHERE id = ? AND user_id = ?')
      .get(mapId, req.user!.sub);
    if (!existing) {
      res.status(404).json({ detail: 'Mind map not found.' });
      return;
    }
    db.sqlite.prepare('DELETE FROM mind_maps WHERE id = ? AND user_id = ?').run(mapId, req.user!.sub);
    res.json({ deleted: true, id: mapId });
  });

  // --- EXAM DEADLINES ---
  router.get('/exams', requireAuth, (req: AuthenticatedRequest, res) => {
    const todayStr =
      typeof req.query.today === 'string' && isValidIsoDate(req.query.today)
        ? req.query.today
        : getTodayIsoDate();

    const rows = db.sqlite
      .prepare(
        `SELECT e.*, d.filename AS document_filename
         FROM exam_deadlines e
         LEFT JOIN documents d ON d.id = e.document_id
         WHERE e.user_id = ?
         ORDER BY CASE WHEN e.status = 'upcoming' THEN 0 ELSE 1 END ASC, e.exam_date ASC, e.id DESC`,
      )
      .all(req.user!.sub) as unknown as ExamDeadlineRow[];

    res.json({
      exams: rows.map((e) => ({
        ...e,
        days_remaining: diffDaysIso(e.exam_date, todayStr),
      })),
    });
  });

  router.post('/exams', requireAuth, (req: AuthenticatedRequest, res) => {
    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    const subject =
      typeof req.body?.subject === 'string' && req.body.subject.trim().length > 0
        ? req.body.subject.trim()
        : 'General';
    const examDate = typeof req.body?.exam_date === 'string' ? req.body.exam_date.trim() : '';
    const priority =
      typeof req.body?.priority === 'string' &&
      ['high', 'medium', 'low'].includes(req.body.priority)
        ? req.body.priority
        : 'medium';
    const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim() : '';
    const documentId =
      req.body?.document_id !== undefined && req.body?.document_id !== null && req.body?.document_id !== ''
        ? Number(req.body.document_id)
        : null;
    const todayStr =
      typeof req.body?.today === 'string' && isValidIsoDate(req.body.today)
        ? req.body.today
        : getTodayIsoDate();

    if (title.length < 2) {
      res.status(400).json({ detail: 'Exam title must be at least 2 characters.' });
      return;
    }
    if (!isValidIsoDate(examDate)) {
      res.status(400).json({ detail: 'Please select a valid exam date (YYYY-MM-DD).' });
      return;
    }

    if (documentId !== null) {
      const owned = db.sqlite
        .prepare('SELECT id FROM documents WHERE id = ? AND user_id = ?')
        .get(documentId, req.user!.sub);
      if (!owned) {
        res.status(404).json({ detail: 'Selected document not found.' });
        return;
      }
    }

    const insertRes = db.sqlite
      .prepare(
        `INSERT INTO exam_deadlines (user_id, document_id, title, subject, exam_date, priority, notes, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'upcoming')`,
      )
      .run(req.user!.sub, documentId, title, subject, examDate, priority, notes);

    const created = db.sqlite
      .prepare(
        `SELECT e.*, d.filename AS document_filename
         FROM exam_deadlines e
         LEFT JOIN documents d ON d.id = e.document_id
         WHERE e.id = ?`,
      )
      .get(Number(insertRes.lastInsertRowid)) as unknown as ExamDeadlineRow;

    res.status(201).json({
      exam: {
        ...created,
        days_remaining: diffDaysIso(created.exam_date, todayStr),
      },
    });
  });

  router.patch('/exams/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const examId = Number(req.params.id);
    const existing = db.sqlite
      .prepare('SELECT * FROM exam_deadlines WHERE id = ? AND user_id = ?')
      .get(examId, req.user!.sub) as unknown as ExamDeadlineRow | undefined;

    if (!existing) {
      res.status(404).json({ detail: 'Exam deadline not found.' });
      return;
    }

    const nextStatus =
      typeof req.body?.status === 'string' && ['upcoming', 'completed'].includes(req.body.status)
        ? req.body.status
        : existing.status;
    const nextDate =
      typeof req.body?.exam_date === 'string' && isValidIsoDate(req.body.exam_date.trim())
        ? req.body.exam_date.trim()
        : existing.exam_date;
    const nextPriority =
      typeof req.body?.priority === 'string' && ['high', 'medium', 'low'].includes(req.body.priority)
        ? req.body.priority
        : existing.priority;
    const nextNotes =
      typeof req.body?.notes === 'string' ? req.body.notes.trim() : existing.notes;

    const todayStr =
      typeof req.body?.today === 'string' && isValidIsoDate(req.body.today)
        ? req.body.today
        : getTodayIsoDate();

    db.sqlite
      .prepare(
        `UPDATE exam_deadlines
         SET status = ?, exam_date = ?, priority = ?, notes = ?
         WHERE id = ? AND user_id = ?`,
      )
      .run(nextStatus, nextDate, nextPriority, nextNotes, examId, req.user!.sub);

    const updated = db.sqlite
      .prepare(
        `SELECT e.*, d.filename AS document_filename
         FROM exam_deadlines e
         LEFT JOIN documents d ON d.id = e.document_id
         WHERE e.id = ?`,
      )
      .get(examId) as unknown as ExamDeadlineRow;

    res.json({
      exam: {
        ...updated,
        days_remaining: diffDaysIso(updated.exam_date, todayStr),
      },
    });
  });

  router.delete('/exams/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const examId = Number(req.params.id);
    const existing = db.sqlite
      .prepare('SELECT id FROM exam_deadlines WHERE id = ? AND user_id = ?')
      .get(examId, req.user!.sub);
    if (!existing) {
      res.status(404).json({ detail: 'Exam deadline not found.' });
      return;
    }
    db.sqlite
      .prepare('DELETE FROM exam_deadlines WHERE id = ? AND user_id = ?')
      .run(examId, req.user!.sub);
    res.json({ deleted: true, id: examId });
  });

  // --- EVERYDAY LEARNING ---
  router.get('/daily-learning', requireAuth, (req: AuthenticatedRequest, res) => {
    const userId = req.user!.sub;
    const studyDate =
      typeof req.query.date === 'string' && isValidIsoDate(req.query.date)
        ? req.query.date
        : getTodayIsoDate();

    const tasks = db.sqlite
      .prepare(
        `SELECT * FROM daily_study_tasks
         WHERE user_id = ? AND study_date = ?
         ORDER BY completed ASC, id DESC`,
      )
      .all(userId, studyDate) as unknown as DailyStudyTaskRow[];

    const logRow = db.sqlite
      .prepare('SELECT * FROM daily_study_logs WHERE user_id = ? AND study_date = ?')
      .get(userId, studyDate) as unknown as DailyStudyLogRow | undefined;

    const allLogRows = db.sqlite
      .prepare('SELECT study_date, minutes_studied FROM daily_study_logs WHERE user_id = ?')
      .all(userId) as Array<{ study_date: string; minutes_studied: number }>;
    const minutesByDate = new Map(allLogRows.map((r) => [r.study_date, r.minutes_studied]));

    const completedTasksByDateRows = db.sqlite
      .prepare(
        `SELECT study_date, COUNT(*) AS cnt
         FROM daily_study_tasks
         WHERE user_id = ? AND completed = 1
         GROUP BY study_date`,
      )
      .all(userId) as Array<{ study_date: string; cnt: number }>;
    const tasksByDate = new Map(completedTasksByDateRows.map((r) => [r.study_date, r.cnt]));

    const activeDates = new Set<string>();
    for (const r of allLogRows) {
      if (r.minutes_studied > 0) activeDates.add(r.study_date);
    }
    for (const r of completedTasksByDateRows) {
      if (r.cnt > 0) activeDates.add(r.study_date);
    }

    const streaks = computeStreaks(activeDates, studyDate);
    const weeklyActivity = Array.from({ length: 7 }, (_, i) => {
      const dateStr = addDaysIso(studyDate, i - 6);
      return {
        date: dateStr,
        minutes: minutesByDate.get(dateStr) ?? 0,
        completed_tasks: tasksByDate.get(dateStr) ?? 0,
      };
    });

    res.json({
      study_date: studyDate,
      minutes_studied: logRow?.minutes_studied ?? 0,
      daily_goal_minutes: 30,
      tasks: tasks.map((t) => ({ ...t, completed: Boolean(t.completed) })),
      streak: {
        current_streak: streaks.current_streak,
        longest_streak: streaks.longest_streak,
        total_active_days: activeDates.size,
      },
      weekly_activity: weeklyActivity,
    });
  });

  router.post('/daily-learning/tasks', requireAuth, (req: AuthenticatedRequest, res) => {
    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    const studyDate =
      typeof req.body?.study_date === 'string' && isValidIsoDate(req.body.study_date)
        ? req.body.study_date
        : getTodayIsoDate();
    const targetMinutes = Math.min(
      240,
      Math.max(5, Number(req.body?.target_minutes) || 20),
    );

    if (title.length < 2) {
      res.status(400).json({ detail: 'Task description must be at least 2 characters.' });
      return;
    }

    const insertRes = db.sqlite
      .prepare(
        `INSERT INTO daily_study_tasks (user_id, study_date, title, target_minutes, completed)
         VALUES (?, ?, ?, ?, 0)`,
      )
      .run(req.user!.sub, studyDate, title, targetMinutes);

    const created = db.sqlite
      .prepare('SELECT * FROM daily_study_tasks WHERE id = ?')
      .get(Number(insertRes.lastInsertRowid)) as unknown as DailyStudyTaskRow;

    res.status(201).json({
      task: { ...created, completed: Boolean(created.completed) },
    });
  });

  router.patch('/daily-learning/tasks/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const taskId = Number(req.params.id);
    const existing = db.sqlite
      .prepare('SELECT * FROM daily_study_tasks WHERE id = ? AND user_id = ?')
      .get(taskId, req.user!.sub) as unknown as DailyStudyTaskRow | undefined;
    if (!existing) {
      res.status(404).json({ detail: 'Daily study task not found.' });
      return;
    }

    const completed = Boolean(req.body?.completed);
    db.sqlite
      .prepare('UPDATE daily_study_tasks SET completed = ? WHERE id = ? AND user_id = ?')
      .run(completed ? 1 : 0, taskId, req.user!.sub);

    const updated = db.sqlite
      .prepare('SELECT * FROM daily_study_tasks WHERE id = ?')
      .get(taskId) as unknown as DailyStudyTaskRow;

    res.json({
      task: { ...updated, completed: Boolean(updated.completed) },
    });
  });

  router.delete('/daily-learning/tasks/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const taskId = Number(req.params.id);
    const existing = db.sqlite
      .prepare('SELECT id FROM daily_study_tasks WHERE id = ? AND user_id = ?')
      .get(taskId, req.user!.sub);
    if (!existing) {
      res.status(404).json({ detail: 'Daily study task not found.' });
      return;
    }
    db.sqlite
      .prepare('DELETE FROM daily_study_tasks WHERE id = ? AND user_id = ?')
      .run(taskId, req.user!.sub);
    res.json({ deleted: true, id: taskId });
  });

  router.post('/daily-learning/log', requireAuth, (req: AuthenticatedRequest, res) => {
    const studyDate =
      typeof req.body?.study_date === 'string' && isValidIsoDate(req.body.study_date)
        ? req.body.study_date
        : getTodayIsoDate();
    const minutes = Math.trunc(Number(req.body?.minutes) || 0);

    if (minutes < 1 || minutes > 600) {
      res.status(400).json({ detail: 'Minutes must be between 1 and 600.' });
      return;
    }

    db.sqlite
      .prepare(
        `INSERT INTO daily_study_logs (user_id, study_date, minutes_studied)
         VALUES (?, ?, ?)
         ON CONFLICT(user_id, study_date)
         DO UPDATE SET minutes_studied = minutes_studied + excluded.minutes_studied,
                       updated_at = datetime('now')`,
      )
      .run(req.user!.sub, studyDate, minutes);

    const row = db.sqlite
      .prepare('SELECT * FROM daily_study_logs WHERE user_id = ? AND study_date = ?')
      .get(req.user!.sub, studyDate) as unknown as DailyStudyLogRow;

    res.json({ log: row });
  });

  return router;
}
