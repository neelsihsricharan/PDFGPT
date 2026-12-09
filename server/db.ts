import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export interface UserRow {
  id: number;
  name: string;
  email: string;
  password_hash: string;
  created_at: string;
}

export interface PasswordResetTokenRow {
  id: number;
  user_id: number;
  token_hash: string;
  attempts: number;
  expires_at: string;
  used_at: string | null;
  created_at: string;
}

export interface DocumentRow {
  id: number;
  user_id: number;
  filename: string;
  file_size: number;
  page_count: number;
  upload_date: string;
  processing_status: 'processing' | 'ready' | 'failed';
  error_message: string | null;
}

export interface DocumentChunkRow {
  id: number;
  document_id: number;
  user_id: number;
  chunk_index: number;
  chunk_text: string;
  page_number: number;
  token_count: number;
}

export interface VectorEntryRow {
  id: number;
  user_id: number;
  document_id: number;
  chunk_id: number;
  embedding_json: string;
}

export interface ConversationRow {
  id: number;
  user_id: number;
  document_id: number | null;
  title: string;
  created_at: string;
  updated_at: string;
}

export interface MessageRow {
  id: number;
  conversation_id: number;
  role: 'user' | 'assistant';
  content: string;
  sources_json: string | null;
  created_at: string;
}

export interface FlashcardRow {
  id: number;
  user_id: number;
  document_id: number | null;
  topic: string;
  question: string;
  answer: string;
  status: 'unreviewed' | 'known' | 'needs_revision';
  created_at: string;
}

export interface QuizResultRow {
  id: number;
  user_id: number;
  document_id: number | null;
  topic: string;
  score: number;
  total_questions: number;
  details_json: string | null;
  created_at: string;
}

export interface WeakTopicRow {
  id: number;
  user_id: number;
  topic: string;
  correct_count: number;
  total_attempts: number;
  accuracy: number;
  attempt_count: number;
  updated_at: string;
}

export interface MindMapRow {
  id: number;
  user_id: number;
  document_id: number | null;
  document_filename?: string | null;
  title: string;
  central_topic: string;
  tree_json: string;
  created_at: string;
}

export interface ExamDeadlineRow {
  id: number;
  user_id: number;
  document_id: number | null;
  document_filename?: string | null;
  title: string;
  subject: string;
  exam_date: string;
  priority: 'high' | 'medium' | 'low';
  notes: string;
  status: 'upcoming' | 'completed';
  created_at: string;
}

export interface DailyStudyTaskRow {
  id: number;
  user_id: number;
  study_date: string;
  title: string;
  target_minutes: number;
  completed: number;
  created_at: string;
}

export interface DailyStudyLogRow {
  id: number;
  user_id: number;
  study_date: string;
  minutes_studied: number;
  updated_at: string;
}

export class AppDatabase {
  public readonly sqlite: DatabaseSync;

  constructor(dbPath: string = process.env.DATABASE_PATH || './data/notesphere.db') {
    if (dbPath !== ':memory:') {
      const dir = path.dirname(path.resolve(dbPath));
      fs.mkdirSync(dir, { recursive: true });
    }
    this.sqlite = new DatabaseSync(dbPath);
    this.sqlite.exec('PRAGMA foreign_keys = ON;');
    if (dbPath !== ':memory:') {
      this.sqlite.exec('PRAGMA journal_mode = WAL;');
    }
    this.initSchema();
  }

  private initSchema(): void {
    this.sqlite.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);

      CREATE TABLE IF NOT EXISTS password_reset_tokens (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        token_hash TEXT NOT NULL,
        attempts INTEGER NOT NULL DEFAULT 0,
        expires_at TEXT NOT NULL,
        used_at TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE INDEX IF NOT EXISTS idx_reset_tokens_user_id ON password_reset_tokens(user_id);

      CREATE TABLE IF NOT EXISTS documents (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        filename TEXT NOT NULL,
        file_size INTEGER NOT NULL,
        page_count INTEGER NOT NULL DEFAULT 0,
        upload_date TEXT NOT NULL DEFAULT (datetime('now')),
        processing_status TEXT NOT NULL DEFAULT 'processing',
        error_message TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_documents_user_id ON documents(user_id);

      CREATE TABLE IF NOT EXISTS document_chunks (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        chunk_index INTEGER NOT NULL,
        chunk_text TEXT NOT NULL,
        page_number INTEGER NOT NULL,
        token_count INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_chunks_document_id ON document_chunks(document_id);
      CREATE INDEX IF NOT EXISTS idx_chunks_user_id ON document_chunks(user_id);

      CREATE TABLE IF NOT EXISTS vector_entries (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
        chunk_id INTEGER NOT NULL REFERENCES document_chunks(id) ON DELETE CASCADE,
        embedding_json TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_vectors_user_id ON vector_entries(user_id);
      CREATE INDEX IF NOT EXISTS idx_vectors_document_id ON vector_entries(document_id);

      CREATE TABLE IF NOT EXISTS conversations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        document_id INTEGER REFERENCES documents(id) ON DELETE SET NULL,
        title TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE INDEX IF NOT EXISTS idx_conversations_user_id ON conversations(user_id);

      CREATE TABLE IF NOT EXISTS messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
        role TEXT NOT NULL,
        content TEXT NOT NULL,
        sources_json TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE INDEX IF NOT EXISTS idx_messages_conversation_id ON messages(conversation_id);

      CREATE TABLE IF NOT EXISTS flashcards (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        document_id INTEGER REFERENCES documents(id) ON DELETE SET NULL,
        topic TEXT NOT NULL DEFAULT 'General',
        question TEXT NOT NULL,
        answer TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'unreviewed',
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE INDEX IF NOT EXISTS idx_flashcards_user_id ON flashcards(user_id);

      CREATE TABLE IF NOT EXISTS quiz_results (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        document_id INTEGER REFERENCES documents(id) ON DELETE SET NULL,
        topic TEXT NOT NULL,
        score INTEGER NOT NULL,
        total_questions INTEGER NOT NULL,
        details_json TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE INDEX IF NOT EXISTS idx_quiz_results_user_id ON quiz_results(user_id);

      CREATE TABLE IF NOT EXISTS weak_topics (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        topic TEXT NOT NULL,
        correct_count INTEGER NOT NULL DEFAULT 0,
        total_attempts INTEGER NOT NULL DEFAULT 0,
        accuracy REAL NOT NULL DEFAULT 0,
        attempt_count INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        UNIQUE(user_id, topic)
      );
      CREATE INDEX IF NOT EXISTS idx_weak_topics_user_id ON weak_topics(user_id);

      CREATE TABLE IF NOT EXISTS mind_maps (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        document_id INTEGER REFERENCES documents(id) ON DELETE SET NULL,
        title TEXT NOT NULL,
        central_topic TEXT NOT NULL,
        tree_json TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE INDEX IF NOT EXISTS idx_mind_maps_user_id ON mind_maps(user_id);

      CREATE TABLE IF NOT EXISTS exam_deadlines (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        document_id INTEGER REFERENCES documents(id) ON DELETE SET NULL,
        title TEXT NOT NULL,
        subject TEXT NOT NULL DEFAULT 'General',
        exam_date TEXT NOT NULL,
        priority TEXT NOT NULL DEFAULT 'medium',
        notes TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'upcoming',
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE INDEX IF NOT EXISTS idx_exam_deadlines_user_id ON exam_deadlines(user_id);

      CREATE TABLE IF NOT EXISTS daily_study_tasks (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        study_date TEXT NOT NULL,
        title TEXT NOT NULL,
        target_minutes INTEGER NOT NULL DEFAULT 20,
        completed INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE INDEX IF NOT EXISTS idx_daily_tasks_user_date ON daily_study_tasks(user_id, study_date);

      CREATE TABLE IF NOT EXISTS daily_study_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        study_date TEXT NOT NULL,
        minutes_studied INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        UNIQUE(user_id, study_date)
      );
      CREATE INDEX IF NOT EXISTS idx_daily_logs_user_date ON daily_study_logs(user_id, study_date);
    `);
  }

  close(): void {
    this.sqlite.close();
  }
}
