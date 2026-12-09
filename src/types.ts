export type NavSection =
  | 'dashboard'
  | 'upload'
  | 'documents'
  | 'chat'
  | 'flashcards'
  | 'mind-maps'
  | 'quiz'
  | 'exams'
  | 'daily-learning'
  | 'analytics'
  | 'history'
  | 'settings';

export interface User {
  id: number;
  name: string;
  email: string;
  created_at: string;
}

export interface WorkshopDocument {
  id: number;
  user_id: number;
  filename: string;
  file_size: number;
  page_count: number;
  upload_date: string;
  processing_status: 'processing' | 'ready' | 'failed';
  error_message: string | null;
  chunk_count?: number;
}

export interface SourceCitation {
  documentId: number;
  filename: string;
  pageNumber: number;
  excerpt: string;
  score: number;
}

export interface ChatMessage {
  id: number;
  conversation_id: number;
  role: 'user' | 'assistant';
  content: string;
  sources?: SourceCitation[];
  created_at: string;
}

export interface Conversation {
  id: number;
  user_id: number;
  document_id: number | null;
  title: string;
  created_at: string;
  updated_at: string;
  message_count?: number;
}

export interface Flashcard {
  id: number;
  user_id: number;
  document_id: number | null;
  document_filename?: string | null;
  topic: string;
  question: string;
  answer: string;
  status: 'unreviewed' | 'known' | 'needs_revision';
  created_at: string;
}

export interface QuizQuestion {
  topic: string;
  question: string;
  options: [string, string, string, string];
  correctIndex: number;
  explanation: string;
  sourceRef: string;
}

export interface GradedQuizItem extends QuizQuestion {
  selectedIndex: number;
  isCorrect: boolean;
  detailedExplanation: string;
}

export interface QuizResult {
  id: number;
  user_id: number;
  document_id: number | null;
  document_filename?: string | null;
  topic: string;
  score: number;
  total_questions: number;
  details: GradedQuizItem[];
  created_at: string;
}

export interface WeakTopic {
  id: number;
  user_id: number;
  topic: string;
  correct_count: number;
  total_attempts: number;
  accuracy: number;
  attempt_count: number;
  updated_at: string;
}

export interface StudyRecommendation {
  topic: string;
  accuracy: number;
  recommendation: string;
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

export interface MindMap {
  id: number;
  user_id: number;
  document_id: number | null;
  document_filename?: string | null;
  title: string;
  tree: GeneratedMindMap;
  created_at: string;
}

export interface ExamDeadline {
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
  days_remaining: number;
  created_at: string;
}

export interface DailyStudyTask {
  id: number;
  user_id: number;
  study_date: string;
  title: string;
  target_minutes: number;
  completed: boolean;
  created_at: string;
}

export interface WeeklyActivityDay {
  date: string;
  minutes: number;
  completed_tasks: number;
}

export interface DailyLearningData {
  study_date: string;
  minutes_studied: number;
  daily_goal_minutes: number;
  tasks: DailyStudyTask[];
  streak: {
    current_streak: number;
    longest_streak: number;
    total_active_days: number;
  };
  weekly_activity: WeeklyActivityDay[];
}

export interface ProgressSummary {
  totals: {
    documents: number;
    questions_asked: number;
    flashcards: number;
    flashcards_known: number;
    flashcards_revision: number;
    quizzes_taken: number;
    average_quiz_accuracy: number | null;
  };
  recent_documents: WorkshopDocument[];
  recent_conversations: Conversation[];
  weak_topics: WeakTopic[];
  upcoming_exams: ExamDeadline[];
  daily_learning: {
    study_date: string;
    minutes_studied: number;
    daily_goal_minutes: number;
    completed_tasks: number;
    total_tasks: number;
    current_streak: number;
  };
}
