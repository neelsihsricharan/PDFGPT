import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  MessageSquare,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { api, getLocalIsoDate } from '../api/client';
import type { ExamDeadline, WorkshopDocument } from '../types';
import { EditorialSectionHeader, OrganicTerracottaShape } from './EditorialArt';

function formatCountdown(days: number, status: ExamDeadline['status']): string {
  if (status === 'completed') return 'Completed';
  if (days < 0) {
    const overdue = Math.abs(days);
    return `${overdue} ${overdue === 1 ? 'day' : 'days'} overdue`;
  }
  if (days === 0) return 'Due today';
  if (days === 1) return '1 day left';
  return `${days} days left`;
}

function formatReadableDate(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  return new Date(y, m - 1, d).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function ExamDeadlinesView({
  onPracticeTopic,
  onAskTopic,
}: {
  onPracticeTopic: (topic: string) => void;
  onAskTopic: (topic: string) => void;
}) {
  const [exams, setExams] = useState<ExamDeadline[]>([]);
  const [documents, setDocuments] = useState<WorkshopDocument[]>([]);
  const [filter, setFilter] = useState<'all' | 'upcoming' | 'completed'>('all');

  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('');
  const [examDate, setExamDate] = useState(getLocalIsoDate());
  const [priority, setPriority] = useState<'high' | 'medium' | 'low'>('high');
  const [documentId, setDocumentId] = useState<number | null>(null);
  const [notes, setNotes] = useState('');

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [examsRes, docsRes] = await Promise.all([
        api.listExams(),
        api.listDocuments('', 1, 100),
      ]);
      setExams(examsRes.exams);
      setDocuments(docsRes.documents.filter((d) => d.processing_status === 'ready'));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load exam deadlines.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const res = await api.createExam({
        title,
        subject: subject.trim() || 'General',
        exam_date: examDate,
        priority,
        document_id: documentId,
        notes,
      });
      setExams((prev) => [res.exam, ...prev]);
      setTitle('');
      setSubject('');
      setNotes('');
      setDocumentId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save exam deadline.');
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleStatus(exam: ExamDeadline) {
    setError(null);
    const nextStatus = exam.status === 'upcoming' ? 'completed' : 'upcoming';
    try {
      const res = await api.updateExam(exam.id, { status: nextStatus });
      setExams((prev) => prev.map((item) => (item.id === exam.id ? res.exam : item)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update exam status.');
    }
  }

  async function handleDelete(id: number) {
    setError(null);
    try {
      await api.deleteExam(id);
      setExams((prev) => prev.filter((item) => item.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete exam deadline.');
    }
  }

  const upcomingCount = exams.filter((e) => e.status === 'upcoming').length;
  const dueSoonCount = exams.filter(
    (e) => e.status === 'upcoming' && e.days_remaining >= 0 && e.days_remaining <= 7,
  ).length;
  const completedCount = exams.filter((e) => e.status === 'completed').length;

  const visibleExams = exams.filter((e) => (filter === 'all' ? true : e.status === filter));

  return (
    <div className="space-y-7">
      <EditorialSectionHeader
        index="06"
        kicker="Exam Calendar"
        title="Upcoming"
        italicWord="deadlines"
        subtitle="Keep every exam date, syllabus note, and revision quiz anchored to a clear countdown."
      />

      {/* KPI Summary Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-5">
        <div className="editorial-card editorial-card-hover rounded-2xl p-5">
          <div className="flex items-start justify-between gap-2">
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#817A72]">
              01 · Upcoming Exams
            </p>
            <span className="editorial-tile p-2 rounded-xl text-[#D95732]">
              <CalendarClock className="w-4 h-4" aria-hidden="true" />
            </span>
          </div>
          <p className="mt-2 font-playfair text-4xl font-bold text-[#171714] tabular-nums">
            {upcomingCount}
          </p>
          <p className="mt-1 text-xs text-[#635D56]">Scheduled exam deadlines</p>
        </div>

        <div className="editorial-card editorial-card-hover rounded-2xl p-5">
          <div className="flex items-start justify-between gap-2">
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#817A72]">
              02 · Due Within 7 Days
            </p>
            <span className="editorial-tile p-2 rounded-xl text-[#B84929]">
              <AlertCircle className="w-4 h-4" aria-hidden="true" />
            </span>
          </div>
          <p className="mt-2 font-playfair text-4xl font-bold text-[#B84929] tabular-nums">
            {dueSoonCount}
          </p>
          <p className="mt-1 text-xs text-[#635D56]">High-urgency revision window</p>
        </div>

        <div className="editorial-card editorial-card-hover rounded-2xl p-5">
          <div className="flex items-start justify-between gap-2">
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#817A72]">
              03 · Completed
            </p>
            <span className="editorial-tile p-2 rounded-xl text-emerald-700">
              <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
            </span>
          </div>
          <p className="mt-2 font-playfair text-4xl font-bold text-emerald-700 tabular-nums">
            {completedCount}
          </p>
          <p className="mt-1 text-xs text-[#635D56]">Finished assessments</p>
        </div>
      </section>

      {error && (
        <div role="alert" className="bg-red-50 border border-red-200 rounded-xl p-4 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Asymmetrical 5/7 Form + Countdown Schedule */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Add Exam Deadline in Cream Studio Card */}
        <section className="lg:col-span-5 relative overflow-hidden bg-[#E8D8CA] border border-[#D7C4B4] rounded-3xl p-6 sm:p-7">
          <OrganicTerracottaShape
            variant="corner"
            className="w-36 absolute -top-12 -right-12 opacity-15"
          />

          <div className="relative z-10 pb-4 border-b border-[#D7C4B4]">
            <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#B84929] font-semibold">
              New Milestone
            </p>
            <h3 className="mt-1 font-playfair text-xl font-bold text-[#171714]">
              Add Exam Deadline
            </h3>
          </div>

          <form onSubmit={handleCreate} className="relative z-10 mt-5 space-y-4">
            <div>
              <label htmlFor="exam-title" className="block text-xs font-medium text-[#635D56] mb-1.5">
                Exam Title
              </label>
              <input
                id="exam-title"
                type="text"
                required
                minLength={2}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Operating Systems Midterm"
                className="w-full px-3.5 py-2.5 text-sm editorial-input rounded-xl text-[#171714] placeholder:text-[#817A72]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="exam-subject" className="block text-xs font-medium text-[#635D56] mb-1.5">
                  Subject / Topic
                </label>
                <input
                  id="exam-subject"
                  type="text"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="e.g. Virtual Memory"
                  className="w-full px-3.5 py-2.5 text-sm editorial-input rounded-xl text-[#171714] placeholder:text-[#817A72]"
                />
              </div>

              <div>
                <label htmlFor="exam-date" className="block text-xs font-medium text-[#635D56] mb-1.5">
                  Exam Date
                </label>
                <input
                  id="exam-date"
                  type="date"
                  required
                  value={examDate}
                  onChange={(e) => setExamDate(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm editorial-input rounded-xl text-[#171714]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="exam-priority" className="block text-xs font-medium text-[#635D56] mb-1.5">
                  Priority
                </label>
                <select
                  id="exam-priority"
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as 'high' | 'medium' | 'low')}
                  className="w-full px-3.5 py-2.5 text-sm editorial-input rounded-xl text-[#171714]"
                >
                  <option value="high">High Priority</option>
                  <option value="medium">Medium Priority</option>
                  <option value="low">Low Priority</option>
                </select>
              </div>

              <div>
                <label htmlFor="exam-doc" className="block text-xs font-medium text-[#635D56] mb-1.5">
                  Linked Notes PDF
                </label>
                <select
                  id="exam-doc"
                  value={documentId ?? ''}
                  onChange={(e) =>
                    setDocumentId(e.target.value === '' ? null : Number(e.target.value))
                  }
                  className="w-full px-3.5 py-2.5 text-sm editorial-input rounded-xl text-[#171714]"
                >
                  <option value="">None (All Notes)</option>
                  {documents.map((doc) => (
                    <option key={doc.id} value={doc.id}>
                      {doc.filename}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="exam-notes" className="block text-xs font-medium text-[#635D56] mb-1.5">
                Syllabus / Revision Notes (Optional)
              </label>
              <textarea
                id="exam-notes"
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Chapters 1–4, review page tables & TLB diagrams"
                className="w-full px-3.5 py-2.5 text-sm editorial-input rounded-xl text-[#171714] placeholder:text-[#817A72] resize-none"
              />
            </div>

            <button
              type="submit"
              disabled={saving}
              className="w-full px-4 py-3 editorial-btn-primary disabled:opacity-50 text-sm font-medium rounded-xl flex items-center justify-center gap-2"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>{saving ? 'Saving Deadline...' : 'Save Exam Deadline'}</span>
            </button>
          </form>
        </section>

        {/* Exam Schedule List */}
        <section className="lg:col-span-7 editorial-card rounded-3xl p-6 sm:p-7 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#E4D4C6]">
            <div>
              <h3 className="font-playfair text-xl font-bold text-[#171714]">
                Exam Countdown Schedule
              </h3>
              <p className="text-xs text-[#635D56] mt-0.5">
                Sorted by nearest exam date so high-priority revision stays visible.
              </p>
            </div>
            <div className="inline-flex bg-[#E8D8CA] border border-[#D7C4B4] p-1 rounded-xl gap-1 self-start sm:self-auto">
              {(['all', 'upcoming', 'completed'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setFilter(tab)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg capitalize transition-colors ${
                    filter === tab
                      ? 'bg-white text-[#171714] shadow-[0_2px_6px_rgba(23,23,20,0.08)]'
                      : 'text-[#635D56] hover:text-[#171714]'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <div className="h-48 bg-[#F7EFE7] rounded-2xl animate-pulse" />
          ) : visibleExams.length === 0 ? (
            <div className="py-12 text-center">
              <span className="editorial-tile w-12 h-12 rounded-2xl inline-flex items-center justify-center text-[#D95732] mb-3">
                <Calendar className="w-5 h-5" aria-hidden="true" />
              </span>
              <p className="font-cormorant italic text-xl text-[#171714]">
                No exam deadlines found
              </p>
              <p className="text-xs text-[#635D56] mt-1">
                Add your next quiz, midterm, or final exam date on the left to track its countdown.
              </p>
            </div>
          ) : (
            <ul className="space-y-3.5">
              {visibleExams.map((exam) => {
                const isDone = exam.status === 'completed';
                const countdownColor = isDone
                  ? 'text-emerald-700'
                  : exam.days_remaining <= 3
                    ? 'text-red-700'
                    : exam.days_remaining <= 7
                      ? 'text-[#B84929]'
                      : 'text-[#D95732]';

                return (
                  <li
                    key={exam.id}
                    className={`bg-[#F7EFE7] border border-[#E4D4C6] rounded-2xl p-5 flex flex-col gap-3 ${
                      isDone ? 'opacity-75' : ''
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h4
                          className={`font-playfair text-lg font-bold ${
                            isDone ? 'line-through text-[#817A72]' : 'text-[#171714]'
                          }`}
                        >
                          {exam.title}
                        </h4>
                        <p className="text-xs text-[#635D56] mt-1">
                          {formatReadableDate(exam.exam_date)} · {exam.subject} · {exam.priority} priority
                          {exam.document_filename ? ` · ${exam.document_filename}` : ''}
                        </p>
                        {exam.notes && (
                          <p className="text-xs text-[#635D56] mt-2 leading-relaxed">{exam.notes}</p>
                        )}
                      </div>

                      <div className="text-left sm:text-right shrink-0">
                        <p className={`text-sm font-semibold font-mono tabular-nums ${countdownColor}`}>
                          {formatCountdown(exam.days_remaining, exam.status)}
                        </p>
                        <p className="text-[11px] text-[#817A72] font-mono">{exam.exam_date}</p>
                      </div>
                    </div>

                    <div className="pt-3 border-t border-[#DECDBF] flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onAskTopic(exam.subject || exam.title)}
                          className="px-3 py-1.5 text-xs font-medium text-[#B84929] editorial-btn-secondary rounded-lg flex items-center gap-1.5"
                        >
                          <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Ask AI</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onPracticeTopic(exam.subject || exam.title)}
                          className="px-3 py-1.5 text-xs font-medium editorial-btn-primary rounded-lg flex items-center gap-1.5"
                        >
                          <ClipboardCheck className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Practice Quiz</span>
                        </button>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleToggleStatus(exam)}
                          className="px-3 py-1.5 text-xs font-medium text-[#171714] editorial-btn-secondary rounded-lg flex items-center gap-1.5"
                        >
                          {isDone ? (
                            <>
                              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Reopen</span>
                            </>
                          ) : (
                            <>
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                              <span>Mark Completed</span>
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete exam ${exam.title}`}
                          onClick={() => handleDelete(exam.id)}
                          className="p-2 text-[#817A72] hover:text-red-700 rounded-lg"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
