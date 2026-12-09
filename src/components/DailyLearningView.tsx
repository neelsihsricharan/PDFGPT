import { useCallback, useEffect, useState } from 'react';
import {
  CalendarCheck,
  Check,
  CheckSquare,
  Clock,
  Flame,
  Plus,
  Trash2,
  Trophy,
} from 'lucide-react';
import { api, getLocalIsoDate } from '../api/client';
import type { DailyLearningData, NavSection } from '../types';
import { EditorialSectionHeader, OrganicTerracottaShape } from './EditorialArt';

function formatShortWeekday(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  return new Date(y, m - 1, d).toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'numeric',
    day: 'numeric',
  });
}

export function DailyLearningView({
  onNavigate,
}: {
  onNavigate: (section: NavSection) => void;
}) {
  const [data, setData] = useState<DailyLearningData | null>(null);
  const [taskTitle, setTaskTitle] = useState('');
  const [targetMinutes, setTargetMinutes] = useState(20);
  const [customMinutes, setCustomMinutes] = useState(25);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const today = getLocalIsoDate();

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getDailyLearning(today);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load daily learning tracker.');
    } finally {
      setLoading(false);
    }
  }, [today]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleLogMinutes(minutes: number) {
    setError(null);
    setBusy(true);
    try {
      await api.logDailyMinutes(minutes, today);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not log study minutes.');
    } finally {
      setBusy(false);
    }
  }

  async function handleAddTask(e: React.FormEvent) {
    e.preventDefault();
    if (taskTitle.trim().length < 2) return;
    setError(null);
    setBusy(true);
    try {
      await api.createDailyTask({
        title: taskTitle.trim(),
        target_minutes: targetMinutes,
        study_date: today,
      });
      setTaskTitle('');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add daily study task.');
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleTask(id: number, completed: boolean) {
    setError(null);
    try {
      await api.toggleDailyTask(id, !completed);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update study task.');
    }
  }

  async function handleDeleteTask(id: number) {
    setError(null);
    try {
      await api.deleteDailyTask(id);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove study task.');
    }
  }

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-28 editorial-card rounded-2xl animate-pulse" />
          ))}
        </div>
        <div className="h-64 editorial-card rounded-3xl animate-pulse" />
      </div>
    );
  }

  const minutesStudied = data?.minutes_studied ?? 0;
  const dailyGoal = data?.daily_goal_minutes ?? 30;
  const goalPct = Math.min(100, Math.round((minutesStudied / Math.max(1, dailyGoal)) * 100));
  const tasks = data?.tasks ?? [];
  const completedTasksCount = tasks.filter((t) => t.completed).length;

  return (
    <div className="space-y-7">
      <EditorialSectionHeader
        index="07"
        kicker="Daily Cadence"
        title="Everyday"
        italicWord="learning"
        subtitle="Build lasting momentum with focused study blocks, streak tracking, and an actionable daily checklist."
      />

      {/* Streak & Daily Progress KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
        <div className="editorial-card editorial-card-hover rounded-2xl p-5">
          <div className="flex items-start justify-between gap-2">
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#817A72]">
              01 · Current Streak
            </p>
            <span className="editorial-tile p-2 rounded-xl text-[#D95732]">
              <Flame className="w-4 h-4" aria-hidden="true" />
            </span>
          </div>
          <p className="mt-2 font-playfair text-4xl font-bold text-[#171714] tabular-nums">
            {data?.streak.current_streak ?? 0}d
          </p>
          <p className="mt-1 text-xs text-[#635D56]">Consecutive study days</p>
        </div>

        <div className="editorial-card editorial-card-hover rounded-2xl p-5">
          <div className="flex items-start justify-between gap-2">
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#817A72]">
              02 · Longest Streak
            </p>
            <span className="editorial-tile p-2 rounded-xl text-[#B84929]">
              <Trophy className="w-4 h-4" aria-hidden="true" />
            </span>
          </div>
          <p className="mt-2 font-playfair text-4xl font-bold text-[#171714] tabular-nums">
            {data?.streak.longest_streak ?? 0}d
          </p>
          <p className="mt-1 text-xs text-[#635D56]">
            {data?.streak.total_active_days ?? 0} total active days
          </p>
        </div>

        <div className="editorial-card editorial-card-hover rounded-2xl p-5">
          <div className="flex items-start justify-between gap-2">
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#817A72]">
              03 · Today&apos;s Study Time
            </p>
            <span className="editorial-tile p-2 rounded-xl text-[#D95732]">
              <Clock className="w-4 h-4" aria-hidden="true" />
            </span>
          </div>
          <p className="mt-2 font-playfair text-4xl font-bold text-[#B84929] tabular-nums">
            {minutesStudied}m
          </p>
          <p className="mt-1 text-xs text-[#635D56] tabular-nums">
            Goal: {dailyGoal}m ({goalPct}%)
          </p>
        </div>

        <div className="editorial-card editorial-card-hover rounded-2xl p-5">
          <div className="flex items-start justify-between gap-2">
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#817A72]">
              04 · Daily Tasks Done
            </p>
            <span className="editorial-tile p-2 rounded-xl text-emerald-700">
              <CheckSquare className="w-4 h-4" aria-hidden="true" />
            </span>
          </div>
          <p className="mt-2 font-playfair text-4xl font-bold text-[#171714] tabular-nums">
            {completedTasksCount}/{tasks.length}
          </p>
          <p className="mt-1 text-xs text-[#635D56]">Planned for {today}</p>
        </div>
      </section>

      {error && (
        <div role="alert" className="bg-red-50 border border-red-200 rounded-xl p-4 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Daily Goal Meter & Quick Study Time Logger */}
      <section className="relative overflow-hidden editorial-card rounded-3xl p-6 sm:p-7 space-y-4">
        <OrganicTerracottaShape
          variant="corner"
          className="w-40 absolute -top-12 -right-12 opacity-12"
        />

        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="font-playfair text-xl font-bold text-[#171714]">
              Daily Study Goal Progress
            </h3>
            <p className="text-xs text-[#635D56] mt-0.5">
              Log study sessions or complete tasks today to extend your active learning streak.
            </p>
          </div>
          <p className="text-sm font-semibold font-mono tabular-nums text-[#B84929]">
            {minutesStudied} / {dailyGoal} min
          </p>
        </div>

        <div className="relative z-10 w-full h-3 bg-[#E8D8CA] rounded-full overflow-hidden">
          <div
            className="h-full rounded-full bg-[#D95732] transition-all duration-300"
            style={{ width: `${goalPct}%` }}
          />
        </div>

        <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            {[15, 30, 45].map((mins) => (
              <button
                key={mins}
                type="button"
                disabled={busy}
                onClick={() => handleLogMinutes(mins)}
                className="px-3.5 py-2 text-xs font-medium text-[#B84929] editorial-btn-secondary rounded-xl whitespace-nowrap disabled:opacity-50"
              >
                +{mins} min
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleLogMinutes(customMinutes);
            }}
            className="flex items-center gap-2"
          >
            <label htmlFor="custom-study-mins" className="sr-only">
              Custom study minutes
            </label>
            <input
              id="custom-study-mins"
              type="number"
              min={1}
              max={600}
              value={customMinutes}
              onChange={(e) => setCustomMinutes(Math.max(1, Number(e.target.value) || 1))}
              className="w-20 px-3 py-2 text-xs editorial-input rounded-xl text-[#171714] font-mono tabular-nums"
            />
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 editorial-btn-primary disabled:opacity-50 text-xs font-medium rounded-xl whitespace-nowrap"
            >
              Log Study Time
            </button>
          </form>
        </div>
      </section>

      {/* Asymmetrical 7/5 Checklist + 7-Day Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Daily Learning Checklist */}
        <section className="lg:col-span-7 editorial-card rounded-3xl p-6 sm:p-7 space-y-5">
          <div className="pb-4 border-b border-[#E4D4C6] flex items-center justify-between gap-3">
            <div>
              <h3 className="font-playfair text-xl font-bold text-[#171714]">
                Today&apos;s Study Checklist
              </h3>
              <p className="text-xs text-[#635D56] mt-0.5">
                Break revision into small daily blocks across notes, flashcards, and quizzes.
              </p>
            </div>
            <span className="editorial-tile p-2.5 rounded-xl text-[#D95732]">
              <CalendarCheck className="w-4 h-4" aria-hidden="true" />
            </span>
          </div>

          <form onSubmit={handleAddTask} className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
            <div className="sm:col-span-7">
              <label htmlFor="daily-task-title" className="block text-xs font-medium text-[#635D56] mb-1">
                Study Task
              </label>
              <input
                id="daily-task-title"
                type="text"
                required
                minLength={2}
                value={taskTitle}
                onChange={(e) => setTaskTitle(e.target.value)}
                placeholder="e.g. Review 10 flashcards on TCP flow control"
                className="w-full px-3.5 py-2.5 text-sm editorial-input rounded-xl text-[#171714] placeholder:text-[#817A72]"
              />
            </div>

            <div className="sm:col-span-3">
              <label htmlFor="daily-task-mins" className="block text-xs font-medium text-[#635D56] mb-1">
                Minutes
              </label>
              <select
                id="daily-task-mins"
                value={targetMinutes}
                onChange={(e) => setTargetMinutes(Number(e.target.value))}
                className="w-full px-3 py-2.5 text-sm editorial-input rounded-xl text-[#171714]"
              >
                <option value={10}>10 min</option>
                <option value={20}>20 min</option>
                <option value={30}>30 min</option>
                <option value={45}>45 min</option>
                <option value={60}>60 min</option>
              </select>
            </div>

            <div className="sm:col-span-2">
              <button
                type="submit"
                disabled={busy}
                className="w-full px-3 py-2.5 editorial-btn-primary disabled:opacity-50 text-sm font-medium rounded-xl flex items-center justify-center gap-1"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                <span>Add</span>
              </button>
            </div>
          </form>

          {tasks.length === 0 ? (
            <p className="py-8 text-center font-cormorant italic text-lg text-[#635D56]">
              No daily tasks added for today yet. Add a focused study goal above to start checking off progress.
            </p>
          ) : (
            <ul className="space-y-2.5">
              {tasks.map((task) => (
                <li
                  key={task.id}
                  className="bg-[#F7EFE7] border border-[#E4D4C6] rounded-2xl px-4 py-3 flex items-center justify-between gap-3"
                >
                  <button
                    type="button"
                    onClick={() => handleToggleTask(task.id, task.completed)}
                    className="flex items-center gap-3 text-left flex-1 min-w-0"
                  >
                    <span
                      className={`w-5 h-5 rounded-md flex items-center justify-center shrink-0 border transition-colors ${
                        task.completed
                          ? 'bg-[#D95732] border-[#B84929] text-white'
                          : 'bg-white border-[#CBB6A4] text-transparent'
                      }`}
                    >
                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <p
                        className={`text-sm font-medium truncate ${
                          task.completed ? 'line-through text-[#817A72]' : 'text-[#171714]'
                        }`}
                      >
                        {task.title}
                      </p>
                      <p className="text-xs text-[#635D56] font-mono tabular-nums">
                        Target: {task.target_minutes} min
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    aria-label={`Delete task ${task.title}`}
                    onClick={() => handleDeleteTask(task.id)}
                    className="p-1.5 text-[#817A72] hover:text-red-700 rounded-lg shrink-0"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* 7-Day Activity & Study Shortcuts in Cream Studio Card */}
        <section className="lg:col-span-5 bg-[#E8D8CA] border border-[#D7C4B4] rounded-3xl p-6 sm:p-7 space-y-5">
          <div className="pb-4 border-b border-[#D7C4B4]">
            <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#B84929] font-semibold">
              Weekly Rhythm
            </p>
            <h3 className="mt-1 font-playfair text-xl font-bold text-[#171714]">
              7-Day Learning Activity
            </h3>
            <p className="text-xs text-[#635D56] mt-0.5">
              Daily minutes studied and tasks completed across the past week.
            </p>
          </div>

          <ul className="space-y-3">
            {(data?.weekly_activity ?? []).map((day) => {
              const barPct = Math.min(100, Math.round((day.minutes / Math.max(1, dailyGoal)) * 100));
              const isToday = day.date === today;
              return (
                <li key={day.date} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className={`font-medium ${isToday ? 'text-[#B84929] font-semibold' : 'text-[#171714]'}`}>
                      {formatShortWeekday(day.date)}
                      {isToday ? ' (Today)' : ''}
                    </span>
                    <span className="text-[#635D56] font-mono tabular-nums">
                      {day.minutes}m · {day.completed_tasks} {day.completed_tasks === 1 ? 'task' : 'tasks'}
                    </span>
                  </div>
                  <div className="w-full h-2 bg-white/80 rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#D95732]"
                      style={{ width: `${barPct}%` }}
                    />
                  </div>
                </li>
              );
            })}
          </ul>

          <div className="pt-3 border-t border-[#D7C4B4] flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => onNavigate('flashcards')}
              className="px-4 py-2 text-xs font-medium text-[#B84929] editorial-btn-secondary rounded-xl"
            >
              Review Flashcards
            </button>
            <button
              type="button"
              onClick={() => onNavigate('quiz')}
              className="px-4 py-2 text-xs font-medium editorial-btn-primary rounded-xl"
            >
              Take Daily Quiz
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
