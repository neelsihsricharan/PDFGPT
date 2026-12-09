import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, ClipboardCheck, XCircle } from 'lucide-react';
import { api } from '../api/client';
import type { GradedQuizItem, QuizQuestion, QuizResult, WorkshopDocument } from '../types';
import { EditorialSectionHeader, OrganicTerracottaShape } from './EditorialArt';

export function QuizView({
  initialDocumentId,
  initialTopicHint = '',
  onClearInitialTopic,
  onViewAnalytics,
}: {
  initialDocumentId: number | null;
  initialTopicHint?: string;
  onClearInitialTopic?: () => void;
  onViewAnalytics?: () => void;
}) {
  const [documents, setDocuments] = useState<WorkshopDocument[]>([]);
  const [selectedDocId, setSelectedDocId] = useState<number | null>(initialDocumentId);
  const [topicHint, setTopicHint] = useState(initialTopicHint);
  const [count, setCount] = useState(5);
  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [graded, setGraded] = useState<{
    score: number;
    total: number;
    items: GradedQuizItem[];
  } | null>(null);
  const [history, setHistory] = useState<QuizResult[]>([]);
  const [generating, setGenerating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadWorkspace = useCallback(async () => {
    try {
      const [docsRes, histRes] = await Promise.all([
        api.listDocuments('', 1, 100),
        api.getQuizHistory(),
      ]);
      setDocuments(docsRes.documents.filter((d) => d.processing_status === 'ready'));
      setHistory(histRes.history);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load quiz workspace.');
    }
  }, []);

  useEffect(() => {
    loadWorkspace();
  }, [loadWorkspace]);

  useEffect(() => {
    if (initialDocumentId !== null) {
      setSelectedDocId(initialDocumentId);
    }
  }, [initialDocumentId]);

  useEffect(() => {
    if (initialTopicHint) {
      setTopicHint(initialTopicHint);
      onClearInitialTopic?.();
    }
  }, [initialTopicHint, onClearInitialTopic]);

  async function handleGenerateQuiz() {
    setError(null);
    setGraded(null);
    setAnswers({});
    setGenerating(true);
    try {
      const res = await api.generateQuiz(selectedDocId, count, topicHint.trim());
      setQuestions(res.questions);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not generate quiz.');
    } finally {
      setGenerating(false);
    }
  }

  async function handleSubmitQuiz() {
    if (questions.length === 0) return;
    const unanswered = questions.findIndex((_, idx) => answers[idx] === undefined);
    if (unanswered !== -1) {
      setError(`Please select an option for Question ${unanswered + 1} before submitting.`);
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      const res = await api.submitQuiz({
        document_id: selectedDocId,
        items: questions.map((q, idx) => ({
          ...q,
          selectedIndex: answers[idx],
        })),
      });
      setGraded({
        score: res.quizResult.score,
        total: res.quizResult.total_questions,
        items: res.gradedItems,
      });
      await loadWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit quiz.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-7">
      <EditorialSectionHeader
        index="05"
        kicker="Adaptive Assessment"
        title="Practice"
        italicWord="quizzes"
        subtitle="Test recall against your own PDFs with grounded answer explanations and automatic weak-topic tracking."
      />

      {/* Quiz Generator Bar */}
      <section className="editorial-card rounded-3xl p-6 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 flex-1">
          <div>
            <label
              htmlFor="quiz-doc-select"
              className="block text-xs font-medium text-[#635D56] mb-1.5"
            >
              Notes Scope
            </label>
            <select
              id="quiz-doc-select"
              value={selectedDocId ?? 'all'}
              onChange={(e) =>
                setSelectedDocId(e.target.value === 'all' ? null : Number(e.target.value))
              }
              className="w-full px-3.5 py-2.5 text-sm editorial-input rounded-xl text-[#171714]"
            >
              <option value="all">All Uploaded Notes</option>
              {documents.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.filename}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="quiz-topic-input"
              className="block text-xs font-medium text-[#635D56] mb-1.5"
            >
              Topic Focus (Optional)
            </label>
            <input
              id="quiz-topic-input"
              type="text"
              value={topicHint}
              onChange={(e) => setTopicHint(e.target.value)}
              placeholder="e.g., TCP handshake"
              className="w-full px-3.5 py-2.5 text-sm editorial-input rounded-xl text-[#171714] placeholder:text-[#817A72]"
            />
          </div>

          <div>
            <label
              htmlFor="quiz-count-select"
              className="block text-xs font-medium text-[#635D56] mb-1.5"
            >
              Question Count
            </label>
            <select
              id="quiz-count-select"
              value={count}
              onChange={(e) => setCount(Number(e.target.value))}
              className="w-full px-3.5 py-2.5 text-sm editorial-input rounded-xl text-[#171714]"
            >
              <option value={3}>3 questions</option>
              <option value={5}>5 questions</option>
              <option value={8}>8 questions</option>
            </select>
          </div>
        </div>

        <button
          type="button"
          disabled={generating || documents.length === 0}
          onClick={handleGenerateQuiz}
          className="px-6 py-2.5 editorial-btn-primary disabled:opacity-50 text-sm font-medium rounded-xl whitespace-nowrap shrink-0"
        >
          {generating ? 'Generating Quiz...' : 'Generate Quiz'}
        </button>
      </section>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {error}
        </div>
      )}

      {/* Active Quiz Questions */}
      {questions.length > 0 && !graded && (
        <section className="space-y-5">
          {questions.map((q, qIdx) => (
            <div key={qIdx} className="editorial-card rounded-3xl p-6 sm:p-7">
              <div className="flex items-center justify-between text-xs text-[#817A72] mb-2">
                <span className="font-mono uppercase tracking-[0.14em] text-[11px]">
                  Question <span className="tabular-nums text-[#B84929] font-semibold">{qIdx + 1}</span> of{' '}
                  <span className="tabular-nums">{questions.length}</span>
                </span>
                <span className="font-medium text-[#635D56]">{q.topic}</span>
              </div>
              <p className="font-playfair text-xl font-bold text-[#171714] leading-snug">
                {q.question}
              </p>

              <fieldset className="mt-4 space-y-2.5">
                <legend className="sr-only">Answer choices for question {qIdx + 1}</legend>
                {q.options.map((opt, oIdx) => {
                  const chosen = answers[qIdx] === oIdx;
                  return (
                    <label
                      key={oIdx}
                      className={`flex items-center gap-3 px-4 py-3.5 rounded-2xl text-sm cursor-pointer border transition-colors ${
                        chosen
                          ? 'bg-[#E8D8CA] border-[#D95732] text-[#171714] font-medium'
                          : 'bg-[#F7EFE7] border-[#E4D4C6] text-[#635D56] hover:bg-white hover:text-[#171714]'
                      }`}
                    >
                      <input
                        type="radio"
                        name={`quiz-q-${qIdx}`}
                        checked={chosen}
                        onChange={() => setAnswers((prev) => ({ ...prev, [qIdx]: oIdx }))}
                        className="accent-[#D95732]"
                      />
                      <span>{opt}</span>
                    </label>
                  );
                })}
              </fieldset>
            </div>
          ))}

          <div className="flex justify-end">
            <button
              type="button"
              disabled={submitting}
              onClick={handleSubmitQuiz}
              className="px-6 py-3 editorial-btn-primary disabled:opacity-50 text-sm font-medium rounded-xl"
            >
              {submitting ? 'Grading & Generating Explanations...' : 'Submit Answers'}
            </button>
          </div>
        </section>
      )}

      {/* Graded Quiz Results */}
      {graded && (
        <section className="space-y-5">
          <div className="relative overflow-hidden bg-[#E8D8CA] border border-[#D7C4B4] rounded-3xl p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <OrganicTerracottaShape
              variant="corner"
              className="w-40 absolute -bottom-12 -right-12 opacity-20"
            />
            <div className="relative z-10">
              <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#B84929] font-semibold">
                Assessment Summary
              </p>
              <h3 className="mt-1 font-playfair text-2xl font-bold text-[#171714]">
                Quiz Results Saved
              </h3>
              <p className="text-sm text-[#635D56] mt-1">
                Your topic accuracy has been updated in Learning Analytics with next study steps.
              </p>
              <div className="mt-4 flex flex-wrap items-center gap-2.5">
                {onViewAnalytics && (
                  <button
                    type="button"
                    onClick={onViewAnalytics}
                    className="px-4 py-2 text-xs font-medium editorial-btn-primary rounded-xl"
                  >
                    View Study Suggestions
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setGraded(null);
                    setQuestions([]);
                    setAnswers({});
                  }}
                  className="px-4 py-2 text-xs font-medium text-[#171714] editorial-btn-secondary rounded-xl"
                >
                  Start Another Quiz
                </button>
              </div>
            </div>
            <div className="relative z-10 text-left sm:text-right">
              <p className="font-playfair text-4xl font-bold text-[#B84929] tabular-nums">
                {graded.score}/{graded.total}
              </p>
              <p className="text-xs text-[#635D56] font-mono tabular-nums mt-1">
                {Math.round((graded.score / graded.total) * 100)}% accuracy
              </p>
            </div>
          </div>

          {graded.items.map((item, idx) => (
            <div key={idx} className="editorial-card rounded-3xl p-6">
              <div className="flex items-center justify-between gap-2 text-xs mb-2">
                <span className="font-mono text-[#817A72] uppercase tracking-wider">{item.topic}</span>
                {item.isCorrect ? (
                  <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    Correct
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-red-700 font-medium">
                    <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                    Incorrect
                  </span>
                )}
              </div>

              <p className="font-playfair text-lg font-bold text-[#171714]">{item.question}</p>

              <div className="mt-3 text-xs space-y-1">
                <p className="text-[#635D56]">
                  Your answer:{' '}
                  <span className={item.isCorrect ? 'text-emerald-700 font-medium' : 'text-red-700 font-medium'}>
                    {item.options[item.selectedIndex]}
                  </span>
                </p>
                {!item.isCorrect && (
                  <p className="text-[#635D56]">
                    Correct answer:{' '}
                    <span className="text-emerald-700 font-medium">
                      {item.options[item.correctIndex]}
                    </span>
                  </p>
                )}
              </div>

              <div className="mt-3.5 p-4 bg-[#F7EFE7] border border-[#E4D4C6] rounded-2xl text-[15px] text-[#171714] leading-relaxed font-cormorant">
                {item.detailedExplanation}
              </div>
            </div>
          ))}
        </section>
      )}

      {/* Past Quiz History */}
      <section className="editorial-card rounded-3xl p-6 sm:p-7">
        <div className="flex items-center gap-2.5 pb-4 border-b border-[#E4D4C6]">
          <span className="editorial-tile p-2 rounded-xl text-[#D95732]">
            <ClipboardCheck className="w-4 h-4" aria-hidden="true" />
          </span>
          <h3 className="font-playfair text-xl font-bold text-[#171714]">Recent Quiz Attempts</h3>
        </div>

        {history.length === 0 ? (
          <p className="py-8 text-center font-cormorant italic text-lg text-[#635D56]">
            No quiz results saved yet. Generate a quiz above to begin.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#E4D4C6] text-xs font-mono uppercase tracking-wider text-[#817A72]">
                  <th className="py-3.5 font-medium">Topic</th>
                  <th className="py-3.5 font-medium">Source</th>
                  <th className="py-3.5 font-medium text-right">Score</th>
                  <th className="py-3.5 font-medium text-right">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4D4C6]">
                {history.map((item) => (
                  <tr key={item.id} className="hover:bg-[#F7EFE7]/60 transition-colors">
                    <td className="py-3.5 font-medium text-[#171714]">{item.topic}</td>
                    <td className="py-3.5 text-[#635D56]">
                      {item.document_filename || 'All Notes'}
                    </td>
                    <td className="py-3.5 text-right font-mono tabular-nums font-semibold text-[#B84929]">
                      {item.score}/{item.total_questions}
                    </td>
                    <td className="py-3.5 text-right font-mono tabular-nums text-xs text-[#817A72]">
                      {new Date(item.created_at).toLocaleDateString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
