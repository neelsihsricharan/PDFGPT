import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  RotateCw,
  Trash2,
  AlertCircle,
} from 'lucide-react';
import { api } from '../api/client';
import type { Flashcard, WorkshopDocument } from '../types';
import { EditorialSectionHeader, OrganicTerracottaShape } from './EditorialArt';

export function FlashcardsView({
  initialDocumentId,
}: {
  initialDocumentId: number | null;
}) {
  const [documents, setDocuments] = useState<WorkshopDocument[]>([]);
  const [cards, setCards] = useState<Flashcard[]>([]);
  const [selectedDocId, setSelectedDocId] = useState<number | null>(initialDocumentId);
  const [count, setCount] = useState(6);
  const [filter, setFilter] = useState<'all' | 'unreviewed' | 'known' | 'needs_revision'>('all');
  const [currentIndex, setCurrentIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [docsRes, cardsRes] = await Promise.all([
        api.listDocuments('', 1, 100),
        api.listFlashcards(filter),
      ]);
      setDocuments(docsRes.documents.filter((d) => d.processing_status === 'ready'));
      setCards(cardsRes.flashcards);
      setCurrentIndex(0);
      setFlipped(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load flashcards.');
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (initialDocumentId !== null) {
      setSelectedDocId(initialDocumentId);
    }
  }, [initialDocumentId]);

  async function handleGenerate() {
    setError(null);
    setGenerating(true);
    try {
      await api.generateFlashcards(selectedDocId, count);
      setFilter('all');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate flashcards.');
    } finally {
      setGenerating(false);
    }
  }

  async function handleMarkStatus(card: Flashcard, status: Flashcard['status']) {
    try {
      const res = await api.updateFlashcardStatus(card.id, status);
      setCards((prev) => prev.map((c) => (c.id === card.id ? res.flashcard : c)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update card status.');
    }
  }

  async function handleDelete(cardId: number) {
    try {
      await api.deleteFlashcard(cardId);
      setCards((prev) => {
        const next = prev.filter((c) => c.id !== cardId);
        if (currentIndex >= next.length) {
          setCurrentIndex(Math.max(0, next.length - 1));
        }
        return next;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete flashcard.');
    }
  }

  const activeCard = cards[currentIndex] ?? null;

  return (
    <div className="space-y-7">
      <EditorialSectionHeader
        index="03"
        kicker="Revision Deck"
        title="Active recall"
        italicWord="flashcards"
        subtitle="Distill dense workshop notes into crisp two-sided study cards and track retention status."
      />

      {/* Generator Toolbar */}
      <section className="editorial-card rounded-3xl p-6 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 flex-1">
          <div>
            <label
              htmlFor="fc-source-select"
              className="block text-xs font-medium text-[#635D56] mb-1.5"
            >
              Source Scope
            </label>
            <select
              id="fc-source-select"
              value={selectedDocId ?? 'all'}
              onChange={(e) =>
                setSelectedDocId(e.target.value === 'all' ? null : Number(e.target.value))
              }
              className="w-full px-3.5 py-2.5 text-sm editorial-input rounded-xl text-[#171714]"
            >
              <option value="all">All Uploaded Notes</option>
              {documents.map((doc) => (
                <option key={doc.id} value={doc.id}>
                  {doc.filename}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="fc-count-select"
              className="block text-xs font-medium text-[#635D56] mb-1.5"
            >
              Cards to Generate
            </label>
            <select
              id="fc-count-select"
              value={count}
              onChange={(e) => setCount(Number(e.target.value))}
              className="w-full px-3.5 py-2.5 text-sm editorial-input rounded-xl text-[#171714]"
            >
              <option value={4}>4 flashcards</option>
              <option value={6}>6 flashcards</option>
              <option value={8}>8 flashcards</option>
            </select>
          </div>
        </div>

        <button
          type="button"
          disabled={generating || documents.length === 0}
          onClick={handleGenerate}
          className="px-6 py-2.5 disabled:opacity-50 text-sm font-medium rounded-xl editorial-btn-primary whitespace-nowrap shrink-0"
        >
          {generating ? 'Generating Flashcards...' : 'Generate Flashcards'}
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

      {/* Filter Segmented Control */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#E8D8CA] border border-[#D7C4B4] rounded-xl">
          {(
            [
              { id: 'all', label: 'All Saved' },
              { id: 'unreviewed', label: 'Unreviewed' },
              { id: 'known', label: 'Known' },
              { id: 'needs_revision', label: 'Need Revision' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                filter === tab.id
                  ? 'bg-white text-[#171714] shadow-[0_2px_6px_rgba(23,23,20,0.08)]'
                  : 'text-[#635D56] hover:text-[#171714]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <p className="text-xs text-[#635D56] font-mono tabular-nums">
          {cards.length} {cards.length === 1 ? 'card' : 'cards'}
        </p>
      </div>

      {/* Interactive Flip Deck */}
      {loading ? (
        <div className="h-64 editorial-card rounded-3xl animate-pulse" />
      ) : !activeCard ? (
        <div className="editorial-card rounded-3xl p-12 text-center">
          <p className="font-cormorant italic text-2xl text-[#171714]">
            No flashcards in this view yet.
          </p>
          <p className="mt-1.5 text-sm text-[#635D56]">
            Generate flashcards from your uploaded workshop notes above to start reviewing.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left 7 Cols: Interactive Flip Card + Deck Controls */}
          <section className="lg:col-span-7 space-y-4">
            <div className="perspective-1000">
              <button
                type="button"
                onClick={() => setFlipped((f) => !f)}
                aria-label={flipped ? 'Show flashcard question' : 'Flip flashcard to show answer'}
                className="w-full text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D95732] rounded-3xl"
              >
                <div
                  className={`relative w-full min-h-[290px] transition-transform duration-500 preserve-3d ${
                    flipped ? 'rotate-y-180' : ''
                  }`}
                >
                  {/* Front (Question) */}
                  <div className="absolute inset-0 backface-hidden overflow-hidden bg-white border border-[#E4D4C6] shadow-[0_14px_34px_rgba(23,23,20,0.06)] rounded-3xl p-8 flex flex-col justify-between">
                    <OrganicTerracottaShape
                      variant="corner"
                      className="w-36 absolute -bottom-12 -right-12 opacity-15"
                    />
                    <div className="relative z-10 flex items-center justify-between text-xs text-[#817A72]">
                      <span className="font-mono uppercase tracking-[0.14em] text-[11px]">
                        {activeCard.topic} ·{' '}
                        <span className="tabular-nums text-[#171714] font-semibold">
                          {currentIndex + 1}/{cards.length}
                        </span>
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-[#B84929] font-medium">
                        <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
                        Click to flip
                      </span>
                    </div>
                    <p className="relative z-10 font-playfair text-2xl sm:text-[26px] font-bold text-[#171714] leading-snug my-4">
                      {activeCard.question}
                    </p>
                    <p className="relative z-10 text-xs text-[#635D56]">
                      Status:{' '}
                      <span className="font-semibold text-[#171714]">
                        {activeCard.status === 'known'
                          ? 'Known'
                          : activeCard.status === 'needs_revision'
                            ? 'Need Revision'
                            : 'Unreviewed'}
                      </span>
                    </p>
                  </div>

                  {/* Back (Answer) */}
                  <div className="absolute inset-0 backface-hidden rotate-y-180 bg-[#E8D8CA] border border-[#D95732]/45 shadow-[0_14px_34px_rgba(23,23,20,0.08)] rounded-3xl p-8 flex flex-col justify-between">
                    <div className="flex items-center justify-between text-xs text-[#635D56]">
                      <span className="font-mono uppercase tracking-[0.14em] text-[11px] font-semibold text-[#B84929]">
                        {activeCard.topic} · Answer
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-[#635D56]">
                        <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
                        Click to see question
                      </span>
                    </div>
                    <p className="font-cormorant text-xl sm:text-2xl font-medium text-[#171714] leading-relaxed my-4">
                      {activeCard.answer}
                    </p>
                    <p className="text-xs text-[#635D56]">
                      Source: {activeCard.document_filename || 'Workshop Notes'}
                    </p>
                  </div>
                </div>
              </button>
            </div>

            {/* Deck Controls */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 editorial-card rounded-2xl p-4">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={currentIndex === 0}
                  onClick={() => {
                    setCurrentIndex((i) => Math.max(0, i - 1));
                    setFlipped(false);
                  }}
                  className="px-3.5 py-2 text-xs font-medium editorial-btn-secondary rounded-xl disabled:opacity-40 flex items-center gap-1"
                >
                  <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                  <span>Previous</span>
                </button>
                <button
                  type="button"
                  disabled={currentIndex >= cards.length - 1}
                  onClick={() => {
                    setCurrentIndex((i) => Math.min(cards.length - 1, i + 1));
                    setFlipped(false);
                  }}
                  className="px-3.5 py-2 text-xs font-medium editorial-btn-secondary rounded-xl disabled:opacity-40 flex items-center gap-1"
                >
                  <span>Next</span>
                  <ChevronRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleMarkStatus(activeCard, 'needs_revision')}
                  className={`px-3.5 py-2 text-xs font-medium rounded-xl border transition-colors flex items-center gap-1.5 ${
                    activeCard.status === 'needs_revision'
                      ? 'bg-[#FFF3E6] border-[#D95732] text-[#B84929]'
                      : 'bg-white border-[#D9C8B8] text-[#635D56] hover:bg-[#F7EFE7] hover:text-[#171714]'
                  }`}
                >
                  <AlertCircle className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Mark for Revision</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleMarkStatus(activeCard, 'known')}
                  className={`px-3.5 py-2 text-xs font-medium rounded-xl border transition-colors flex items-center gap-1.5 ${
                    activeCard.status === 'known'
                      ? 'bg-emerald-50 border-emerald-400 text-emerald-800'
                      : 'bg-white border-[#D9C8B8] text-[#635D56] hover:bg-[#F7EFE7] hover:text-[#171714]'
                  }`}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Mark as Known</span>
                </button>
              </div>
            </div>
          </section>

          {/* Right 5 Cols: Saved Deck Overview */}
          <section className="lg:col-span-5 editorial-card rounded-3xl p-6">
            <div className="pb-3.5 border-b border-[#E4D4C6] flex items-center justify-between">
              <h3 className="font-playfair text-lg font-bold text-[#171714]">
                Saved Flashcard Library
              </h3>
              <span className="font-mono text-xs text-[#817A72] tabular-nums">{cards.length}</span>
            </div>
            <ul className="divide-y divide-[#E4D4C6] max-h-[380px] overflow-y-auto pr-1">
              {cards.map((card, idx) => {
                const isActive = idx === currentIndex;
                return (
                  <li
                    key={card.id}
                    className={`py-3 px-3 -mx-2 rounded-xl flex items-center justify-between gap-3 transition-colors ${
                      isActive ? 'bg-[#E8D8CA]' : 'hover:bg-[#F7EFE7]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setCurrentIndex(idx);
                        setFlipped(false);
                      }}
                      className="text-left flex-1 min-w-0"
                    >
                      <p
                        className={`text-sm font-medium truncate ${
                          isActive ? 'text-[#B84929] font-semibold' : 'text-[#171714]'
                        }`}
                      >
                        {card.question}
                      </p>
                      <p className="text-xs text-[#635D56] mt-0.5">
                        {card.topic} ·{' '}
                        {card.status === 'known'
                          ? 'Known'
                          : card.status === 'needs_revision'
                            ? 'Need Revision'
                            : 'Unreviewed'}
                      </p>
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete flashcard ${card.question}`}
                      onClick={() => handleDelete(card.id)}
                      className="p-2 text-[#817A72] hover:text-red-700 rounded-lg shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        </div>
      )}
    </div>
  );
}
