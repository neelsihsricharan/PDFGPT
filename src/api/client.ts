import type {
  ChatMessage,
  Conversation,
  DailyLearningData,
  DailyStudyTask,
  ExamDeadline,
  Flashcard,
  GradedQuizItem,
  MindMap,
  ProgressSummary,
  QuizQuestion,
  QuizResult,
  SourceCitation,
  StudyRecommendation,
  User,
  WeakTopic,
  WorkshopDocument,
} from '../types';

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/$/, '');

// Keep access token strictly in JS memory (never localStorage or sessionStorage);
// browser refresh persistence is handled seamlessly via server HttpOnly cookie.
let inMemoryToken: string | null = null;

export function setInMemoryToken(token: string | null): void {
  inMemoryToken = token;
}

export function getLocalIsoDate(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

async function apiRequest<T>(
  path: string,
  init: RequestInit = {},
  isMultipart = false,
): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('X-Requested-With', 'XMLHttpRequest');
  if (!isMultipart && !headers.has('Content-Type') && init.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (inMemoryToken) {
    headers.set('Authorization', `Bearer ${inMemoryToken}`);
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers,
    credentials: 'include',
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail =
      typeof data?.detail === 'string'
        ? data.detail
        : `Request failed with status ${response.status}`;
    throw new Error(detail);
  }
  return data as T;
}

export const api = {
  // Auth
  async register(name: string, email: string, password: string) {
    const res = await apiRequest<{ access_token: string; user: User }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ name, email, password }),
    });
    setInMemoryToken(res.access_token);
    return res.user;
  },

  async login(email: string, password: string) {
    const res = await apiRequest<{ access_token: string; user: User }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    setInMemoryToken(res.access_token);
    return res.user;
  },

  async logout() {
    await apiRequest('/auth/logout', { method: 'POST' });
    setInMemoryToken(null);
  },

  async requestPasswordReset(email: string) {
    return apiRequest<{
      message: string;
      reset_code: string | null;
      expires_in_minutes: number;
    }>('/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
  },

  async resetPassword(email: string, code: string, newPassword: string) {
    return apiRequest<{ message: string }>('/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({ email, code, new_password: newPassword }),
    });
  },

  async session() {
    const res = await apiRequest<{ authenticated: boolean; user: User | null }>('/auth/session');
    return res.user;
  },

  async me() {
    const res = await apiRequest<{ user: User }>('/auth/me');
    return res.user;
  },

  // Documents
  async uploadDocuments(files: File[]) {
    const form = new FormData();
    for (const file of files) {
      form.append('files', file);
    }
    return apiRequest<{
      documents: WorkshopDocument[];
      errors: Array<{ filename: string; error: string }>;
    }>('/documents/upload', { method: 'POST', body: form }, true);
  },

  async listDocuments(q = '', page = 1, limit = 50) {
    const params = new URLSearchParams({ q, page: String(page), limit: String(limit) });
    return apiRequest<{ documents: WorkshopDocument[]; total: number }>(`/documents?${params}`);
  },

  async deleteDocument(id: number) {
    return apiRequest<{ deleted: boolean; id: number }>(`/documents/${id}`, {
      method: 'DELETE',
    });
  },

  // Chat & Conversations
  async sendChat(payload: {
    message: string;
    mode: 'all' | 'document';
    document_id?: number | null;
    conversation_id?: number | null;
  }) {
    return apiRequest<{
      conversation: Conversation;
      userMessage: ChatMessage;
      assistantMessage: ChatMessage;
      sources: SourceCitation[];
    }>('/chat', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async listConversations(page = 1, limit = 30) {
    const params = new URLSearchParams({ page: String(page), limit: String(limit) });
    return apiRequest<{ conversations: Conversation[]; total: number }>(
      `/conversations?${params}`,
    );
  },

  async getConversation(id: number) {
    return apiRequest<{ conversation: Conversation; messages: ChatMessage[] }>(
      `/conversations/${id}`,
    );
  },

  async deleteConversation(id: number) {
    return apiRequest<{ deleted: boolean; id: number }>(`/conversations/${id}`, {
      method: 'DELETE',
    });
  },

  // Flashcards
  async generateFlashcards(documentId: number | null, count = 6) {
    return apiRequest<{ flashcards: Flashcard[] }>('/flashcards/generate', {
      method: 'POST',
      body: JSON.stringify({ document_id: documentId, count }),
    });
  },

  async listFlashcards(status?: string, documentId?: number | null) {
    const params = new URLSearchParams();
    if (status && status !== 'all') params.set('status', status);
    if (documentId) params.set('document_id', String(documentId));
    const query = params.toString();
    return apiRequest<{ flashcards: Flashcard[] }>(`/flashcards${query ? `?${query}` : ''}`);
  },

  async updateFlashcardStatus(id: number, status: Flashcard['status']) {
    return apiRequest<{ flashcard: Flashcard }>(`/flashcards/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
  },

  async deleteFlashcard(id: number) {
    return apiRequest<{ deleted: boolean; id: number }>(`/flashcards/${id}`, {
      method: 'DELETE',
    });
  },

  // Quizzes
  async generateQuiz(documentId: number | null, count = 5, topic?: string) {
    return apiRequest<{ questions: QuizQuestion[] }>('/quiz/generate', {
      method: 'POST',
      body: JSON.stringify({ document_id: documentId, count, topic: topic || undefined }),
    });
  },

  async submitQuiz(payload: {
    document_id?: number | null;
    items: Array<QuizQuestion & { selectedIndex: number }>;
  }) {
    return apiRequest<{
      quizResult: QuizResult;
      gradedItems: GradedQuizItem[];
      weakTopics: WeakTopic[];
    }>('/quiz/submit', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async getQuizHistory() {
    return apiRequest<{ history: QuizResult[] }>('/quiz/history');
  },

  // Analytics
  async getWeakTopics() {
    return apiRequest<{
      all_topics: WeakTopic[];
      weak_topics: WeakTopic[];
      strong_topics: WeakTopic[];
      recommendations: StudyRecommendation[];
    }>('/analytics/weak-topics');
  },

  async getProgress() {
    const params = new URLSearchParams({ today: getLocalIsoDate() });
    return apiRequest<ProgressSummary>(`/analytics/progress?${params}`);
  },

  // Mind Maps
  async generateMindMap(documentId: number | null, topic?: string) {
    return apiRequest<{ mind_map: MindMap }>('/mind-maps/generate', {
      method: 'POST',
      body: JSON.stringify({
        document_id: documentId,
        topic: topic?.trim() || undefined,
      }),
    });
  },

  async listMindMaps() {
    return apiRequest<{ mind_maps: MindMap[] }>('/mind-maps');
  },

  async deleteMindMap(id: number) {
    return apiRequest<{ deleted: boolean; id: number }>(`/mind-maps/${id}`, {
      method: 'DELETE',
    });
  },

  // Exam Deadlines
  async listExams() {
    const params = new URLSearchParams({ today: getLocalIsoDate() });
    return apiRequest<{ exams: ExamDeadline[] }>(`/exams?${params}`);
  },

  async createExam(payload: {
    title: string;
    subject: string;
    exam_date: string;
    priority: 'high' | 'medium' | 'low';
    document_id?: number | null;
    notes?: string;
  }) {
    return apiRequest<{ exam: ExamDeadline }>('/exams', {
      method: 'POST',
      body: JSON.stringify({ ...payload, today: getLocalIsoDate() }),
    });
  },

  async updateExam(
    id: number,
    payload: Partial<{
      status: 'upcoming' | 'completed';
      exam_date: string;
      priority: 'high' | 'medium' | 'low';
      notes: string;
    }>,
  ) {
    return apiRequest<{ exam: ExamDeadline }>(`/exams/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ ...payload, today: getLocalIsoDate() }),
    });
  },

  async deleteExam(id: number) {
    return apiRequest<{ deleted: boolean; id: number }>(`/exams/${id}`, {
      method: 'DELETE',
    });
  },

  // Everyday Learning
  async getDailyLearning(date = getLocalIsoDate()) {
    const params = new URLSearchParams({ date });
    return apiRequest<DailyLearningData>(`/daily-learning?${params}`);
  },

  async createDailyTask(payload: {
    title: string;
    target_minutes?: number;
    study_date?: string;
  }) {
    return apiRequest<{ task: DailyStudyTask }>('/daily-learning/tasks', {
      method: 'POST',
      body: JSON.stringify({
        ...payload,
        study_date: payload.study_date || getLocalIsoDate(),
      }),
    });
  },

  async toggleDailyTask(id: number, completed: boolean) {
    return apiRequest<{ task: DailyStudyTask }>(`/daily-learning/tasks/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ completed }),
    });
  },

  async deleteDailyTask(id: number) {
    return apiRequest<{ deleted: boolean; id: number }>(`/daily-learning/tasks/${id}`, {
      method: 'DELETE',
    });
  },

  async logDailyMinutes(minutes: number, studyDate = getLocalIsoDate()) {
    return apiRequest<{ log: { study_date: string; minutes_studied: number } }>(
      '/daily-learning/log',
      {
        method: 'POST',
        body: JSON.stringify({ minutes, study_date: studyDate }),
      },
    );
  },
};
