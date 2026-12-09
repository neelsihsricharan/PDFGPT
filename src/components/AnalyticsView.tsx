import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { api } from '../api/client';
import type { NavSection, QuizResult, StudyRecommendation, WeakTopic } from '../types';
import { EditorialSectionHeader, OrganicTerracottaShape } from './EditorialArt';

export function AnalyticsView({
  onNavigate,
  onRetakeTopicQuiz,
  onAskAboutTopic,
}: {
  onNavigate: (section: NavSection) => void;
  onRetakeTopicQuiz: (topic: string) => void;
  onAskAboutTopic: (topic: string) => void;
}) {
  const [allTopics, setAllTopics] = useState<WeakTopic[]>([]);
  const [weakTopics, setWeakTopics] = useState<WeakTopic[]>([]);
  const [strongTopics, setStrongTopics] = useState<WeakTopic[]>([]);
  const [recommendations, setRecommendations] = useState<StudyRecommendation[]>([]);
  const [history, setHistory] = useState<QuizResult[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([api.getWeakTopics(), api.getQuizHistory()])
      .then(([wtRes, histRes]) => {
        if (!active) return;
        setAllTopics(wtRes.all_topics);
        setWeakTopics(wtRes.weak_topics);
        setStrongTopics(wtRes.strong_topics);
        setRecommendations(wtRes.recommendations);
        setHistory(histRes.history);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load analytics.');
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
      <div className="space-y-5">
        <div className="h-32 editorial-card rounded-2xl animate-pulse" />
        <div className="h-64 editorial-card rounded-3xl animate-pulse" />
      </div>
    );
  }

  if (error) {
    return (
      <div role="alert" className="bg-red-50 border border-red-200 rounded-xl p-5 text-sm text-red-700">
        {error}
      </div>
    );
  }

  return (
    <div className="space-y-7">
      <EditorialSectionHeader
        index="08"
        kicker="Mastery Analytics"
        title="Weak-topic"
        italicWord="insights"
        subtitle="Diagnose quiz accuracy across every subject and jump directly into targeted revision."
      />

      {/* 3-Column Summary Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-5">
        <div className="editorial-card editorial-card-hover rounded-2xl p-5">
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#817A72]">
            01 · Topics Assessed
          </p>
          <p className="mt-2 font-playfair text-4xl font-bold text-[#171714] tabular-nums">
            {allTopics.length}
          </p>
          <p className="mt-1 text-xs text-[#635D56]">Tracked across quizzes</p>
        </div>
        <div className="editorial-card editorial-card-hover rounded-2xl p-5">
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#817A72]">
            02 · Weak Topics (&lt;75%)
          </p>
          <p className="mt-2 font-playfair text-4xl font-bold text-[#B84929] tabular-nums">
            {weakTopics.length}
          </p>
          <p className="mt-1 text-xs text-[#635D56]">Recommended for review</p>
        </div>
        <div className="editorial-card editorial-card-hover rounded-2xl p-5">
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#817A72]">
            03 · Strong Topics (&ge;75%)
          </p>
          <p className="mt-2 font-playfair text-4xl font-bold text-emerald-700 tabular-nums">
            {strongTopics.length}
          </p>
          <p className="mt-1 text-xs text-[#635D56]">Consistently mastered</p>
        </div>
      </section>

      {/* Asymmetrical 7/5 Topic Accuracy & Recommended Next Study Steps */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Topic-Wise Accuracy Bars */}
        <section className="lg:col-span-7 editorial-card rounded-3xl p-6 sm:p-7">
          <h3 className="font-playfair text-xl font-bold text-[#171714] pb-4 border-b border-[#E4D4C6]">
            Topic-Wise Accuracy
          </h3>

          {allTopics.length === 0 ? (
            <div className="py-10 text-center">
              <p className="font-cormorant italic text-xl text-[#171714]">
                No quiz diagnostics recorded yet.
              </p>
              <p className="mt-1 text-xs text-[#635D56]">
                Complete a practice quiz to generate topic accuracy breakdowns.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('quiz')}
                className="mt-4 px-5 py-2.5 text-sm font-medium editorial-btn-primary rounded-xl"
              >
                Take a Practice Quiz
              </button>
            </div>
          ) : (
            <div className="mt-5 space-y-5">
              {allTopics.map((topic) => {
                const isWeak = topic.accuracy < 75;
                const wrongCount = topic.total_attempts - topic.correct_count;
                return (
                  <div key={topic.id} className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                      <div className="flex items-center gap-2">
                        {isWeak ? (
                          <AlertTriangle className="w-4 h-4 text-[#D95732] shrink-0" aria-hidden="true" />
                        ) : (
                          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
                        )}
                        <span className="font-medium text-[#171714]">{topic.topic}</span>
                      </div>

                      <div className="flex items-center gap-3 text-xs tabular-nums font-mono">
                        <span className="text-[#635D56]">
                          {topic.correct_count} correct · {wrongCount} incorrect
                        </span>
                        <span className={isWeak ? 'text-[#B84929] font-semibold' : 'text-emerald-700 font-semibold'}>
                          {topic.accuracy}% ({isWeak ? 'Weak' : 'Strong'})
                        </span>
                      </div>
                    </div>

                    <div className="h-2.5 w-full bg-[#E8D8CA] rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          isWeak ? 'bg-[#D95732]' : 'bg-emerald-600'
                        }`}
                        style={{ width: `${Math.min(100, Math.max(4, topic.accuracy))}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Study Recommendations in Cream Studio Card */}
        <section className="lg:col-span-5 relative overflow-hidden bg-[#E8D8CA] border border-[#D7C4B4] rounded-3xl p-6 sm:p-7">
          <OrganicTerracottaShape
            variant="corner"
            className="w-36 absolute -bottom-12 -right-12 opacity-15"
          />

          <div className="relative z-10 pb-4 border-b border-[#D7C4B4]">
            <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#B84929] font-semibold">
              Study Prescription
            </p>
            <h3 className="mt-1 font-playfair text-xl font-bold text-[#171714]">
              Recommended Next Study Steps
            </h3>
          </div>

          {recommendations.length === 0 ? (
            <p className="relative z-10 py-6 font-cormorant text-lg text-[#171714] leading-relaxed">
              {allTopics.length > 0
                ? 'All assessed topics are above 75% accuracy. Keep reviewing flashcards to retain concepts.'
                : 'No recommendations yet. Take a quiz to diagnose areas needing revision.'}
            </p>
          ) : (
            <ul className="relative z-10 divide-y divide-[#D7C4B4]">
              {recommendations.map((rec) => (
                <li key={rec.topic} className="py-4 space-y-3">
                  <div>
                    <p className="text-sm font-semibold text-[#171714]">
                      {rec.topic}{' '}
                      <span className="text-xs font-mono tabular-nums text-[#B84929]">
                        ({rec.accuracy}%)
                      </span>
                    </p>
                    <p className="mt-1 text-xs text-[#635D56] leading-relaxed">
                      {rec.recommendation}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onAskAboutTopic(rec.topic)}
                      className="px-3 py-1.5 text-xs font-medium text-[#B84929] editorial-btn-secondary rounded-lg"
                    >
                      Ask AI
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigate('flashcards')}
                      className="px-3 py-1.5 text-xs font-medium text-[#171714] editorial-btn-secondary rounded-lg"
                    >
                      Flashcards
                    </button>
                    <button
                      type="button"
                      onClick={() => onRetakeTopicQuiz(rec.topic)}
                      className="px-3.5 py-1.5 text-xs font-medium editorial-btn-primary rounded-lg"
                    >
                      Retake Quiz
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Attempt History */}
      {history.length > 0 && (
        <section className="editorial-card rounded-3xl p-6 sm:p-7">
          <h3 className="font-playfair text-xl font-bold text-[#171714] pb-4 border-b border-[#E4D4C6]">
            Quiz Attempt History
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#E4D4C6] text-xs font-mono uppercase tracking-wider text-[#817A72]">
                  <th className="py-3.5 font-medium">Topics</th>
                  <th className="py-3.5 font-medium text-right">Score</th>
                  <th className="py-3.5 font-medium text-right">Accuracy</th>
                  <th className="py-3.5 font-medium text-right">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4D4C6]">
                {history.map((h) => {
                  const pct = Math.round((h.score / h.total_questions) * 100);
                  return (
                    <tr key={h.id} className="hover:bg-[#F7EFE7]/60 transition-colors">
                      <td className="py-3.5 font-medium text-[#171714]">{h.topic}</td>
                      <td className="py-3.5 text-right font-mono tabular-nums text-[#171714]">
                        {h.score}/{h.total_questions}
                      </td>
                      <td className="py-3.5 text-right font-mono tabular-nums font-semibold text-[#B84929]">
                        {pct}%
                      </td>
                      <td className="py-3.5 text-right font-mono tabular-nums text-xs text-[#817A72]">
                        {new Date(h.created_at).toLocaleDateString()}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
