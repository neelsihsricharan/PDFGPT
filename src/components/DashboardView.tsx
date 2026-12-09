import { useEffect, useState } from 'react';
import {
  ArrowRight,
  FileText,
  MessageSquare,
  AlertTriangle,
  Layers,
  Award,
  CalendarClock,
  Flame,
} from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import type { NavSection, ProgressSummary } from '../types';
import {
  HandDrawnArrow,
  HandDrawnUnderline,
  OrganicTerracottaShape,
} from './EditorialArt';

export function DashboardView({
  onNavigate,
  onOpenConversation,
  onSelectDocForChat,
  onPracticeTopic,
  onAskTopic,
}: {
  onNavigate: (section: NavSection) => void;
  onOpenConversation: (conversationId: number) => void;
  onSelectDocForChat: (docId: number) => void;
  onPracticeTopic: (topic: string) => void;
  onAskTopic?: (topic: string) => void;
}) {
  const { user } = useAuth();
  const [summary, setSummary] = useState<ProgressSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    api
      .getProgress()
      .then((data) => {
        if (active) setSummary(data);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load dashboard.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-44 editorial-card rounded-3xl animate-pulse" />
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-32 editorial-card rounded-2xl animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  if (error || !summary) {
    return (
      <div role="alert" className="bg-red-50 border border-red-200 rounded-2xl p-5 text-sm text-red-700">
        {error || 'Unable to load dashboard metrics.'}
      </div>
    );
  }

  const {
    totals,
    recent_documents,
    recent_conversations,
    weak_topics,
    upcoming_exams,
    daily_learning,
  } = summary;

  const dailyPct = Math.min(
    100,
    Math.round(
      ((daily_learning?.minutes_studied ?? 0) /
        Math.max(1, daily_learning?.daily_goal_minutes ?? 30)) *
        100,
    ),
  );

  return (
    <div className="space-y-7">
      {/* Asymmetrical 7/5 Editorial Hero + Everyday Streak Card */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <section className="lg:col-span-7 relative overflow-hidden bg-white border border-[#E4D4C6] rounded-3xl p-7 sm:p-8 shadow-[0_12px_34px_rgba(23,23,20,0.05)] flex flex-col justify-between">
          <OrganicTerracottaShape
            variant="corner"
            className="w-64 absolute -bottom-16 -right-14 opacity-90"
          />

          <div className="relative z-10 max-w-lg">
            <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-[#B84929] font-semibold">
              01 · Study Atelier
            </p>
            <h2 className="mt-2 font-playfair text-3xl sm:text-4xl font-bold tracking-tight text-[#171714] leading-[1.08]">
              Welcome back,{' '}
              <span className="font-cormorant italic font-semibold text-[#D95732] relative inline-block">
                {user?.name}
                <HandDrawnUnderline className="w-full h-3 absolute -bottom-1 left-0" />
              </span>
            </h2>
            <p className="mt-3 text-sm sm:text-[15px] text-[#635D56] leading-relaxed">
              Ask citation-grounded questions across your PDFs, map key ideas visually, or review weak topics before your next deadline.
            </p>
          </div>

          <div className="relative z-10 mt-6 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('chat')}
              className="px-5 py-2.5 editorial-btn-primary text-sm font-medium rounded-xl whitespace-nowrap"
            >
              Ask Study Partner
            </button>
            <button
              type="button"
              onClick={() => onNavigate('mind-maps')}
              className="px-4 py-2.5 editorial-btn-secondary text-sm font-medium rounded-xl whitespace-nowrap"
            >
              Create Mind Map
            </button>
            <HandDrawnArrow
              direction="up-right"
              color="#171714"
              className="hidden sm:block w-14 h-9 ml-2 opacity-70"
            />
          </div>
        </section>

        {/* Asymmetric Right 5-col Everyday Learning Feature */}
        <section className="lg:col-span-5 bg-[#E8D8CA] border border-[#D4C0AE] rounded-3xl p-6 sm:p-7 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-4 pb-3 border-b border-[#D2BEB0]">
              <div>
                <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#817A72]">
                  Daily Cadence
                </p>
                <h3 className="font-playfair text-lg font-bold text-[#171714]">
                  Everyday Learning
                </h3>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('daily-learning')}
                className="text-xs font-medium text-[#B84929] hover:underline flex items-center gap-1 whitespace-nowrap"
              >
                <span>Open tracker</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3">
              <div className="bg-white border border-[#DFCFC0] rounded-2xl p-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-[#635D56]">Study Streak</span>
                  <Flame className="w-4 h-4 text-[#D95732]" aria-hidden="true" />
                </div>
                <p className="mt-1 font-playfair text-2xl font-bold text-[#171714] tabular-nums">
                  {daily_learning?.current_streak ?? 0}d
                </p>
              </div>

              <div className="bg-white border border-[#DFCFC0] rounded-2xl p-3.5">
                <span className="text-xs text-[#635D56]">Today&apos;s Tasks</span>
                <p className="mt-1 font-playfair text-2xl font-bold text-[#171714] tabular-nums">
                  {daily_learning?.completed_tasks ?? 0}/{daily_learning?.total_tasks ?? 0}
                </p>
              </div>
            </div>

            <div className="mt-4 space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#635D56] font-medium">Daily Study Goal</span>
                <span className="font-mono tabular-nums text-[#B84929] font-semibold">
                  {daily_learning?.minutes_studied ?? 0} / {daily_learning?.daily_goal_minutes ?? 30} min
                </span>
              </div>
              <div className="w-full h-2.5 bg-white/80 border border-[#D4C0AE] rounded-full overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#D95732] transition-all duration-300"
                  style={{ width: `${dailyPct}%` }}
                />
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('daily-learning')}
            className="mt-5 w-full py-2.5 editorial-btn-ink text-xs font-medium rounded-xl"
          >
            Log Study Session
          </button>
        </section>
      </div>

      {/* 4-column Editorial KPI Strip */}
      <section aria-label="Study metrics" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="editorial-card editorial-card-hover rounded-2xl p-5">
          <div className="flex items-start justify-between gap-2">
            <span className="font-mono text-[11px] uppercase tracking-wider text-[#817A72]">
              01 · Documents
            </span>
            <span className="p-1.5 rounded-lg bg-[#F7EFE7] border border-[#E4D4C6] text-[#B84929]">
              <FileText className="w-4 h-4" aria-hidden="true" />
            </span>
          </div>
          <p className="mt-2 font-playfair text-3xl font-bold text-[#171714] tabular-nums">
            {totals.documents}
          </p>
          <p className="mt-1 text-xs text-[#817A72]">Indexed PDF study files</p>
        </div>

        <div className="editorial-card editorial-card-hover rounded-2xl p-5">
          <div className="flex items-start justify-between gap-2">
            <span className="font-mono text-[11px] uppercase tracking-wider text-[#817A72]">
              02 · Questions
            </span>
            <span className="p-1.5 rounded-lg bg-[#F7EFE7] border border-[#E4D4C6] text-[#171714]">
              <MessageSquare className="w-4 h-4" aria-hidden="true" />
            </span>
          </div>
          <p className="mt-2 font-playfair text-3xl font-bold text-[#171714] tabular-nums">
            {totals.questions_asked}
          </p>
          <p className="mt-1 text-xs text-[#817A72]">Grounded RAG queries</p>
        </div>

        <div className="editorial-card editorial-card-hover rounded-2xl p-5">
          <div className="flex items-start justify-between gap-2">
            <span className="font-mono text-[11px] uppercase tracking-wider text-[#817A72]">
              03 · Flashcards
            </span>
            <span className="p-1.5 rounded-lg bg-[#F7EFE7] border border-[#E4D4C6] text-[#B84929]">
              <Layers className="w-4 h-4" aria-hidden="true" />
            </span>
          </div>
          <p className="mt-2 font-playfair text-3xl font-bold text-[#171714] tabular-nums">
            {totals.flashcards}
          </p>
          <p className="mt-1 text-xs text-[#817A72] tabular-nums">
            {totals.flashcards_known} known · {totals.flashcards_revision} revision
          </p>
        </div>

        <div className="editorial-card editorial-card-hover rounded-2xl p-5">
          <div className="flex items-start justify-between gap-2">
            <span className="font-mono text-[11px] uppercase tracking-wider text-[#817A72]">
              04 · Quiz Accuracy
            </span>
            <span className="p-1.5 rounded-lg bg-[#F7EFE7] border border-[#E4D4C6] text-[#171714]">
              <Award className="w-4 h-4" aria-hidden="true" />
            </span>
          </div>
          <p className="mt-2 font-playfair text-3xl font-bold text-[#171714] tabular-nums">
            {totals.average_quiz_accuracy !== null ? `${totals.average_quiz_accuracy}%` : '—'}
          </p>
          <p className="mt-1 text-xs text-[#817A72] tabular-nums">
            {totals.quizzes_taken} {totals.quizzes_taken === 1 ? 'attempt' : 'attempts'} recorded
          </p>
        </div>
      </section>

      {/* Asymmetrical 7 / 5 Archive & Deadlines Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-6">
          {/* Recent Documents */}
          <section className="editorial-card rounded-3xl p-6">
            <div className="flex items-center justify-between gap-4 pb-3.5 border-b border-[#EFE3D7]">
              <h3 className="font-playfair text-lg font-bold text-[#171714]">Recent Documents</h3>
              <button
                type="button"
                onClick={() => onNavigate('documents')}
                className="text-xs font-medium text-[#B84929] hover:underline flex items-center gap-1 whitespace-nowrap"
              >
                <span>View all</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            {recent_documents.length === 0 ? (
              <div className="py-8 text-center">
                <p className="font-cormorant italic text-lg text-[#635D56]">
                  No workshop PDFs uploaded yet.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('upload')}
                  className="mt-3 px-4 py-2 text-xs font-medium text-[#B84929] editorial-btn-secondary rounded-xl"
                >
                  Upload First PDF
                </button>
              </div>
            ) : (
              <ul className="divide-y divide-[#F1E5DA]">
                {recent_documents.map((doc) => (
                  <li key={doc.id} className="py-3.5 flex items-center justify-between gap-4">
                    <div className="flex items-start gap-3 min-w-0">
                      <span className="p-2 rounded-xl bg-[#F7EFE7] border border-[#E4D4C6] text-[#B84929] shrink-0">
                        <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[#171714] truncate">{doc.filename}</p>
                        <p className="text-xs text-[#817A72] tabular-nums">
                          {doc.page_count} pages · {(doc.file_size / 1024).toFixed(1)} KB ·{' '}
                          {doc.processing_status === 'ready' ? 'Ready' : doc.processing_status}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onSelectDocForChat(doc.id)}
                      className="px-3 py-1.5 text-xs font-medium editorial-btn-secondary rounded-lg whitespace-nowrap shrink-0"
                    >
                      Chat
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Recent Conversations */}
          <section className="editorial-card rounded-3xl p-6">
            <div className="flex items-center justify-between gap-4 pb-3.5 border-b border-[#EFE3D7]">
              <h3 className="font-playfair text-lg font-bold text-[#171714]">Recent Conversations</h3>
              <button
                type="button"
                onClick={() => onNavigate('history')}
                className="text-xs font-medium text-[#B84929] hover:underline flex items-center gap-1 whitespace-nowrap"
              >
                <span>View history</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            {recent_conversations.length === 0 ? (
              <div className="py-8 text-center">
                <p className="font-cormorant italic text-lg text-[#635D56]">
                  No study conversations started yet.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('chat')}
                  className="mt-3 px-4 py-2 text-xs font-medium text-[#B84929] editorial-btn-secondary rounded-xl"
                >
                  Start a Conversation
                </button>
              </div>
            ) : (
              <ul className="divide-y divide-[#F1E5DA]">
                {recent_conversations.map((conv) => (
                  <li key={conv.id} className="py-3.5 flex items-center justify-between gap-4">
                    <div className="flex items-start gap-3 min-w-0">
                      <span className="p-2 rounded-xl bg-[#F7EFE7] border border-[#E4D4C6] text-[#635D56] shrink-0">
                        <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[#171714] truncate">{conv.title}</p>
                        <p className="text-xs text-[#817A72] tabular-nums">
                          Updated {new Date(conv.updated_at).toLocaleDateString()}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenConversation(conv.id)}
                      className="px-3 py-1.5 text-xs font-medium editorial-btn-secondary rounded-lg whitespace-nowrap shrink-0"
                    >
                      Open
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        {/* Right 5-col Upcoming Exam Deadlines & Weak Topics */}
        <div className="lg:col-span-5 space-y-6">
          <section className="editorial-card rounded-3xl p-6">
            <div className="flex items-center justify-between gap-4 pb-3.5 border-b border-[#EFE3D7]">
              <h3 className="font-playfair text-lg font-bold text-[#171714]">Upcoming Exam Deadlines</h3>
              <button
                type="button"
                onClick={() => onNavigate('exams')}
                className="text-xs font-medium text-[#B84929] hover:underline flex items-center gap-1 whitespace-nowrap"
              >
                <span>Manage exams</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            {!upcoming_exams || upcoming_exams.length === 0 ? (
              <div className="py-8 text-center">
                <p className="font-cormorant italic text-lg text-[#635D56]">
                  No upcoming exam dates scheduled yet.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('exams')}
                  className="mt-3 px-4 py-2 text-xs font-medium text-[#B84929] editorial-btn-secondary rounded-xl"
                >
                  Add Exam Deadline
                </button>
              </div>
            ) : (
              <ul className="divide-y divide-[#F1E5DA]">
                {upcoming_exams.map((exam) => (
                  <li key={exam.id} className="py-3.5 flex items-center justify-between gap-4">
                    <div className="flex items-start gap-3 min-w-0">
                      <span className="p-2 rounded-xl bg-[#F7EFE7] border border-[#E4D4C6] text-[#B84929] shrink-0">
                        <CalendarClock className="w-3.5 h-3.5" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[#171714] truncate">{exam.title}</p>
                        <p className="text-xs text-[#817A72] truncate">
                          {exam.exam_date} · {exam.subject} · {exam.priority}
                        </p>
                      </div>
                    </div>
                    <span className="text-xs font-semibold font-mono tabular-nums text-[#B84929] shrink-0">
                      {exam.days_remaining === 0
                        ? 'Due today'
                        : exam.days_remaining < 0
                          ? `${Math.abs(exam.days_remaining)}d overdue`
                          : `${exam.days_remaining}d left`}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="editorial-card rounded-3xl p-6">
            <div className="flex items-center justify-between gap-4 pb-3.5 border-b border-[#EFE3D7]">
              <div>
                <h3 className="font-playfair text-lg font-bold text-[#171714]">
                  Weak Topics
                </h3>
                <p className="text-xs text-[#817A72] mt-0.5">
                  Below 75% quiz accuracy
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('analytics')}
                className="text-xs font-medium text-[#B84929] hover:underline flex items-center gap-1 whitespace-nowrap"
              >
                <span>Analytics</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            {weak_topics.length === 0 ? (
              <p className="py-6 font-cormorant italic text-base text-[#635D56]">
                No weak topics flagged yet. Take a practice quiz to evaluate topic mastery.
              </p>
            ) : (
              <ul className="divide-y divide-[#F1E5DA]">
                {weak_topics.map((wt) => (
                  <li key={wt.id} className="py-3.5 flex flex-col gap-2.5">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="p-1.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 shrink-0">
                        <AlertTriangle className="w-4 h-4" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[#171714] truncate">{wt.topic}</p>
                        <p className="text-xs text-[#817A72] tabular-nums">
                          {wt.correct_count}/{wt.total_attempts} correct · {wt.accuracy}% accuracy
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {onAskTopic && (
                        <button
                          type="button"
                          onClick={() => onAskTopic(wt.topic)}
                          className="px-3 py-1.5 text-xs font-medium editorial-btn-secondary rounded-lg whitespace-nowrap"
                        >
                          Ask AI
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onPracticeTopic(wt.topic)}
                        className="px-3.5 py-1.5 text-xs font-medium editorial-btn-primary rounded-lg whitespace-nowrap"
                      >
                        Practice Topic
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
