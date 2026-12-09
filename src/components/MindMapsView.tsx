import { useCallback, useEffect, useState } from 'react';
import {
  BookOpen,
  ClipboardCheck,
  GitBranch,
  MessageSquare,
  Network,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { api } from '../api/client';
import type { MindMap, MindMapBranch, MindMapChildNode, WorkshopDocument } from '../types';
import {
  EditorialSectionHeader,
  HandDrawnArrow,
  OrganicTerracottaShape,
} from './EditorialArt';

export function MindMapsView({
  initialDocumentId,
  onAskTopic,
  onPracticeTopic,
}: {
  initialDocumentId: number | null;
  onAskTopic: (topic: string) => void;
  onPracticeTopic: (topic: string) => void;
}) {
  const [documents, setDocuments] = useState<WorkshopDocument[]>([]);
  const [mindMaps, setMindMaps] = useState<MindMap[]>([]);
  const [selectedDocId, setSelectedDocId] = useState<number | null>(initialDocumentId);
  const [topicHint, setTopicHint] = useState('');
  const [activeMapId, setActiveMapId] = useState<number | null>(null);
  const [selectedBranchIdx, setSelectedBranchIdx] = useState<number>(0);
  const [selectedChildIdx, setSelectedChildIdx] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [docsRes, mapsRes] = await Promise.all([
        api.listDocuments('', 1, 100),
        api.listMindMaps(),
      ]);
      setDocuments(docsRes.documents.filter((d) => d.processing_status === 'ready'));
      setMindMaps(mapsRes.mind_maps);
      setActiveMapId((prev) => {
        if (prev && mapsRes.mind_maps.some((m) => m.id === prev)) return prev;
        return mapsRes.mind_maps[0]?.id ?? null;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load mind maps.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (initialDocumentId !== null) {
      setSelectedDocId(initialDocumentId);
    }
  }, [initialDocumentId]);

  async function handleGenerate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setGenerating(true);
    try {
      const res = await api.generateMindMap(selectedDocId, topicHint);
      setMindMaps((prev) => [res.mind_map, ...prev]);
      setActiveMapId(res.mind_map.id);
      setSelectedBranchIdx(0);
      setSelectedChildIdx(null);
      setTopicHint('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate mind map.');
    } finally {
      setGenerating(false);
    }
  }

  async function handleDelete(id: number) {
    setError(null);
    try {
      await api.deleteMindMap(id);
      setMindMaps((prev) => {
        const next = prev.filter((m) => m.id !== id);
        if (activeMapId === id) {
          setActiveMapId(next[0]?.id ?? null);
          setSelectedBranchIdx(0);
          setSelectedChildIdx(null);
        }
        return next;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete mind map.');
    }
  }

  const activeMap = mindMaps.find((m) => m.id === activeMapId) ?? mindMaps[0] ?? null;
  const activeBranches: MindMapBranch[] = activeMap?.tree?.branches ?? [];
  const activeBranch: MindMapBranch | null = activeBranches[selectedBranchIdx] ?? activeBranches[0] ?? null;
  const activeChild: MindMapChildNode | null =
    activeBranch && selectedChildIdx !== null
      ? activeBranch.children[selectedChildIdx] ?? null
      : null;

  const inspectTopicLabel = activeChild?.label ?? activeBranch?.label ?? activeMap?.tree?.centralTopic ?? '';

  return (
    <div className="space-y-7">
      <EditorialSectionHeader
        index="04"
        kicker="Concept Atlas"
        title="Visual"
        italicWord="mind maps"
        subtitle="Synthesize complex chapters into navigable concept trees, branch summaries, and instant study actions."
      />

      {/* Generator Bar */}
      <form
        onSubmit={handleGenerate}
        className="editorial-card rounded-3xl p-6 grid grid-cols-1 lg:grid-cols-12 gap-4 items-end"
      >
        <div className="lg:col-span-4">
          <label
            htmlFor="mm-source-select"
            className="block text-xs font-medium text-[#635D56] mb-1.5"
          >
            Source Notes
          </label>
          <select
            id="mm-source-select"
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

        <div className="lg:col-span-5">
          <label
            htmlFor="mm-topic-input"
            className="block text-xs font-medium text-[#635D56] mb-1.5"
          >
            Focus Topic (Optional)
          </label>
          <input
            id="mm-topic-input"
            type="text"
            value={topicHint}
            onChange={(e) => setTopicHint(e.target.value)}
            placeholder="e.g. TCP congestion control or memory paging"
            className="w-full px-3.5 py-2.5 text-sm editorial-input rounded-xl text-[#171714] placeholder:text-[#817A72]"
          />
        </div>

        <div className="lg:col-span-3">
          <button
            type="submit"
            disabled={generating || documents.length === 0}
            className="w-full px-5 py-2.5 editorial-btn-primary disabled:opacity-50 text-sm font-medium rounded-xl flex items-center justify-center gap-2 whitespace-nowrap"
          >
            <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{generating ? 'Mapping Notes...' : 'Generate Mind Map'}</span>
          </button>
        </div>
      </form>

      {error && (
        <div role="alert" className="bg-red-50 border border-red-200 rounded-xl p-4 text-sm text-red-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="h-80 editorial-card rounded-3xl animate-pulse" />
      ) : mindMaps.length === 0 ? (
        <section className="relative overflow-hidden editorial-card rounded-3xl p-12 text-center">
          <OrganicTerracottaShape
            variant="corner"
            className="w-48 absolute -bottom-16 -right-12 opacity-15"
          />
          <span className="editorial-tile w-12 h-12 rounded-2xl inline-flex items-center justify-center text-[#D95732] mb-3 relative z-10">
            <Network className="w-6 h-6" aria-hidden="true" />
          </span>
          <h3 className="font-playfair text-2xl font-bold text-[#171714] relative z-10">
            No mind maps created yet
          </h3>
          <p className="mt-2 text-sm text-[#635D56] max-w-md mx-auto relative z-10">
            {documents.length === 0
              ? 'Upload a workshop PDF first to generate a visual concept map from your notes.'
              : 'Pick All Notes or a specific PDF above and click Generate Mind Map to map key concepts.'}
          </p>
        </section>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Saved Mind Maps List in Cream Editorial Rail */}
          <aside className="xl:col-span-3 bg-[#E8D8CA] border border-[#D7C4B4] rounded-3xl p-5 space-y-3">
            <div className="pb-3 border-b border-[#D7C4B4] flex items-center justify-between gap-2">
              <h3 className="font-playfair text-base font-bold text-[#171714]">Saved Maps</h3>
              <span className="text-xs text-[#635D56] font-mono tabular-nums">{mindMaps.length}</span>
            </div>
            <ul className="space-y-2 max-h-[540px] overflow-y-auto pr-0.5">
              {mindMaps.map((map) => {
                const isActive = activeMap?.id === map.id;
                return (
                  <li
                    key={map.id}
                    className={`rounded-2xl p-3 border transition-colors ${
                      isActive
                        ? 'bg-white border-[#D95732] shadow-[0_6px_18px_rgba(23,23,20,0.06)]'
                        : 'bg-[#F7EFE7] border-[#DECDBF] hover:bg-white'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setActiveMapId(map.id);
                          setSelectedBranchIdx(0);
                          setSelectedChildIdx(null);
                        }}
                        className="text-left flex-1 min-w-0"
                      >
                        <p className="text-sm font-semibold text-[#171714] truncate">
                          {map.tree.centralTopic || map.title}
                        </p>
                        <p className="text-xs text-[#635D56] truncate mt-0.5">
                          {map.document_filename || 'All Uploaded Notes'} · {map.tree.branches.length} branches
                        </p>
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete mind map ${map.title}`}
                        onClick={() => handleDelete(map.id)}
                        className="p-1.5 text-[#817A72] hover:text-red-700 rounded-lg shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </aside>

          {/* Interactive Mind Map Tree Canvas */}
          <div className="xl:col-span-9 space-y-6">
            {activeMap && (
              <>
                <section className="relative overflow-hidden editorial-card rounded-3xl p-6 sm:p-7 space-y-6">
                  <OrganicTerracottaShape
                    variant="accent"
                    className="w-52 absolute -top-16 -right-14 opacity-15"
                  />

                  {/* Central Topic Hub */}
                  <div className="relative z-10 flex flex-col items-center text-center">
                    <div className="bg-[#F7EFE7] rounded-2xl px-7 py-5 border border-[#DECDBF] max-w-xl w-full shadow-[0_6px_20px_rgba(23,23,20,0.04)]">
                      <div className="flex items-center justify-center gap-2.5">
                        <span className="editorial-tile p-2 rounded-xl text-[#D95732] bg-white">
                          <Network className="w-4 h-4" aria-hidden="true" />
                        </span>
                        <h3 className="font-playfair text-2xl font-bold text-[#171714]">
                          {activeMap.tree.centralTopic}
                        </h3>
                      </div>
                      <p className="text-xs text-[#635D56] mt-1.5">
                        {activeMap.document_filename || 'All Uploaded Notes'} · Select any branch or concept node to inspect details
                      </p>
                    </div>

                    {/* Hand-drawn stem arrow pointing into branches */}
                    <HandDrawnArrow
                      direction="right-down"
                      color="#D95732"
                      className="w-16 h-10 my-1"
                    />
                  </div>

                  {/* Branch Cards Grid */}
                  <div className="relative z-10 grid grid-cols-1 md:grid-cols-2 gap-4">
                    {activeBranches.map((branch, bIdx) => {
                      const branchSelected = selectedBranchIdx === bIdx && selectedChildIdx === null;
                      return (
                        <article
                          key={`${branch.label}-${bIdx}`}
                          className={`bg-[#F7EFE7] rounded-2xl p-5 border flex flex-col gap-3 transition-all ${
                            selectedBranchIdx === bIdx
                              ? 'border-[#D95732] shadow-[0_8px_22px_rgba(217,87,50,0.08)]'
                              : 'border-[#E4D4C6]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedBranchIdx(bIdx);
                              setSelectedChildIdx(null);
                            }}
                            className="text-left group"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-center gap-2.5 min-w-0">
                                <span
                                  className={`editorial-tile p-1.5 rounded-lg shrink-0 bg-white ${
                                    branchSelected ? 'text-[#D95732]' : 'text-[#635D56]'
                                  }`}
                                >
                                  <GitBranch className="w-4 h-4" aria-hidden="true" />
                                </span>
                                <h4 className="text-sm font-semibold text-[#171714] group-hover:text-[#B84929] transition-colors">
                                  {branch.label}
                                </h4>
                              </div>
                              <span className="text-[11px] font-mono text-[#B84929] font-semibold shrink-0">
                                0{bIdx + 1}
                              </span>
                            </div>
                            <p className="mt-2 text-xs text-[#635D56] leading-relaxed">
                              {branch.summary}
                            </p>
                            {branch.sourceRef && (
                              <p className="mt-1.5 text-[11px] text-[#B84929] font-medium flex items-center gap-1">
                                <BookOpen className="w-3 h-3 shrink-0" aria-hidden="true" />
                                <span>{branch.sourceRef}</span>
                              </p>
                            )}
                          </button>

                          {/* Sub-concept Child Nodes */}
                          {branch.children.length > 0 && (
                            <div className="pt-2.5 border-t border-[#DECDBF] space-y-1.5">
                              {branch.children.map((child, cIdx) => {
                                const childSelected =
                                  selectedBranchIdx === bIdx && selectedChildIdx === cIdx;
                                return (
                                  <button
                                    key={`${child.label}-${cIdx}`}
                                    type="button"
                                    onClick={() => {
                                      setSelectedBranchIdx(bIdx);
                                      setSelectedChildIdx(cIdx);
                                    }}
                                    className={`w-full text-left px-3.5 py-2 rounded-xl text-xs transition-colors flex items-center justify-between gap-2 border ${
                                      childSelected
                                        ? 'bg-[#D95732] border-[#B84929] text-white'
                                        : 'bg-white border-[#E4D4C6] text-[#171714] hover:bg-[#E8D8CA]'
                                    }`}
                                  >
                                    <span className="font-medium truncate">{child.label}</span>
                                    <span
                                      className={`text-[10px] font-mono shrink-0 ${
                                        childSelected ? 'text-[#F1E5DA]' : 'text-[#817A72]'
                                      }`}
                                    >
                                      Inspect
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </article>
                      );
                    })}
                  </div>
                </section>

                {/* Active Node Detail & Study Actions */}
                {activeBranch && (
                  <section className="bg-[#E8D8CA] border border-[#D7C4B4] rounded-3xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="min-w-0">
                      <p className="font-mono text-[11px] uppercase tracking-[0.14em] font-semibold text-[#B84929]">
                        {activeChild ? `${activeBranch.label} · Sub-concept` : 'Selected Branch'}
                        {activeBranch.sourceRef ? ` · ${activeBranch.sourceRef}` : ''}
                      </p>
                      <h4 className="font-playfair text-xl font-bold text-[#171714] mt-0.5">
                        {activeChild ? activeChild.label : activeBranch.label}
                      </h4>
                      <p className="font-cormorant text-lg text-[#171714] mt-1 leading-snug">
                        {activeChild ? activeChild.detail : activeBranch.summary}
                      </p>
                    </div>
                    <div className="flex items-center gap-2.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onAskTopic(inspectTopicLabel)}
                        className="px-4 py-2 text-xs font-medium text-[#B84929] editorial-btn-secondary rounded-xl flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Ask AI</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onPracticeTopic(inspectTopicLabel)}
                        className="px-4 py-2 text-xs font-medium editorial-btn-primary rounded-xl flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <ClipboardCheck className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Quiz Topic</span>
                      </button>
                    </div>
                  </section>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
