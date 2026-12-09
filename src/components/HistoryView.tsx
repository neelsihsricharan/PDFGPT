import { useCallback, useEffect, useState } from 'react';
import { MessageSquare, Trash2 } from 'lucide-react';
import { api } from '../api/client';
import type { Conversation } from '../types';
import { EditorialSectionHeader } from './EditorialArt';

export function HistoryView({
  onOpenConversation,
  onStartNewChat,
}: {
  onOpenConversation: (id: number) => void;
  onStartNewChat: () => void;
}) {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.listConversations(1, 50);
      setConversations(res.conversations);
      setTotal(res.total);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load chat history.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  async function handleDelete(id: number) {
    try {
      await api.deleteConversation(id);
      setConversations((prev) => prev.filter((c) => c.id !== id));
      setTotal((prev) => Math.max(0, prev - 1));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete conversation.');
    }
  }

  return (
    <div className="space-y-7">
      <EditorialSectionHeader
        index="09"
        kicker="Conversation Archive"
        title="Saved chat"
        italicWord="threads"
        subtitle="Resume any previous follow-up study conversation with preserved context and source citations."
        action={
          <button
            type="button"
            onClick={onStartNewChat}
            className="px-4 py-2 text-xs font-medium editorial-btn-primary rounded-xl whitespace-nowrap"
          >
            New Conversation
          </button>
        }
      />

      <section className="editorial-card rounded-3xl p-6 sm:p-7">
        <div className="flex items-center justify-between gap-4 pb-4 border-b border-[#E4D4C6]">
          <h3 className="font-playfair text-xl font-bold text-[#171714]">
            Saved Chat History{' '}
            <span className="text-[#817A72] font-mono text-base font-normal tabular-nums">
              ({total})
            </span>
          </h3>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            {error}
          </div>
        )}

        {loading ? (
          <div className="py-6 space-y-3">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-14 bg-[#F7EFE7] rounded-2xl animate-pulse" />
            ))}
          </div>
        ) : conversations.length === 0 ? (
          <div className="py-12 text-center">
            <span className="editorial-tile inline-flex p-3.5 rounded-2xl text-[#D95732]">
              <MessageSquare className="w-7 h-7" aria-hidden="true" />
            </span>
            <p className="mt-3 font-cormorant italic text-xl text-[#171714]">
              No conversations saved yet.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-[#E4D4C6]">
            {conversations.map((conv) => (
              <li
                key={conv.id}
                className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#171714] truncate">{conv.title}</p>
                  <p className="text-xs text-[#635D56] tabular-nums mt-0.5">
                    {conv.message_count ?? 0} messages · Updated{' '}
                    {new Date(conv.updated_at).toLocaleString()}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onOpenConversation(conv.id)}
                    className="px-3.5 py-1.5 text-xs font-medium text-[#B84929] editorial-btn-secondary rounded-lg"
                  >
                    Open Chat
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete conversation ${conv.title}`}
                    onClick={() => handleDelete(conv.id)}
                    className="p-2 text-[#817A72] hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
