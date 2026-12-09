import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  ArrowUp,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  MessageSquare,
  MessageSquarePlus,
  Trash2,
} from 'lucide-react';
import { api } from '../api/client';
import type { ChatMessage, Conversation, WorkshopDocument } from '../types';
import {
  HandDrawnArrow,
  HandDrawnUnderline,
  OrganicTerracottaShape,
} from './EditorialArt';

const SUGGESTED_QUESTIONS = [
  'Summarize the core concepts covered in these workshop notes.',
  'What are the key definitions and protocols explained?',
  'Explain the main mechanism step by step in simple words.',
];

const QUICK_FOLLOWUPS = [
  'Explain that more',
  'Give a simple example',
  'Summarize key takeaways',
];

function renderFormattedLine(line: string, keyPrefix: string) {
  const parts = line.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={`${keyPrefix}-b-${idx}`} className="font-semibold text-[#171714]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <span key={`${keyPrefix}-t-${idx}`}>{part}</span>;
  });
}

function FormattedMessage({ content }: { content: string }) {
  const lines = content.split('\n');
  return (
    <div className="space-y-2.5">
      {lines.map((line, idx) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={`sp-${idx}`} className="h-1" />;
        return (
          <p key={`ln-${idx}`} className="leading-[1.72]">
            {renderFormattedLine(line, `ln-${idx}`)}
          </p>
        );
      })}
    </div>
  );
}

export function ChatView({
  initialDocumentId,
  initialConversationId,
  initialPrompt = '',
  newChatSignal = 0,
  onClearInitialTargets,
}: {
  initialDocumentId: number | null;
  initialConversationId: number | null;
  initialPrompt?: string;
  newChatSignal?: number;
  onClearInitialTargets: () => void;
}) {
  const [documents, setDocuments] = useState<WorkshopDocument[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConvId, setActiveConvId] = useState<number | null>(initialConversationId);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [mode, setMode] = useState<'all' | 'document'>(
    initialDocumentId ? 'document' : 'all',
  );
  const [selectedDocId, setSelectedDocId] = useState<number | null>(initialDocumentId);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [loadingConv, setLoadingConv] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [expandedSources, setExpandedSources] = useState<Record<number, boolean>>({});
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const skipNextFetchConvIdRef = useRef<number | null>(null);

  const loadMetadata = useCallback(async () => {
    try {
      const [docsRes, convsRes] = await Promise.all([
        api.listDocuments('', 1, 100),
        api.listConversations(1, 30),
      ]);
      const readyDocs = docsRes.documents.filter((d) => d.processing_status === 'ready');
      setDocuments(readyDocs);
      setConversations(convsRes.conversations);
      setSelectedDocId((prev) => prev ?? (readyDocs.length > 0 ? readyDocs[0].id : null));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load chat workspace.');
    }
  }, []);

  useEffect(() => {
    loadMetadata();
  }, [loadMetadata]);

  useEffect(() => {
    if (initialDocumentId) {
      setMode('document');
      setSelectedDocId(initialDocumentId);
      setActiveConvId(null);
      setMessages([]);
      if (initialPrompt) setInput(initialPrompt);
      onClearInitialTargets();
    } else if (initialConversationId) {
      setActiveConvId(initialConversationId);
      onClearInitialTargets();
    } else if (initialPrompt) {
      setActiveConvId(null);
      setMessages([]);
      setInput(initialPrompt);
      onClearInitialTargets();
    }
  }, [initialConversationId, initialDocumentId, initialPrompt, onClearInitialTargets]);

  useEffect(() => {
    if (newChatSignal > 0) {
      skipNextFetchConvIdRef.current = null;
      setActiveConvId(null);
      setMessages([]);
      setError(null);
    }
  }, [newChatSignal]);

  useEffect(() => {
    if (!activeConvId) return;
    if (skipNextFetchConvIdRef.current === activeConvId) {
      skipNextFetchConvIdRef.current = null;
      return;
    }
    let active = true;
    setLoadingConv(true);
    api
      .getConversation(activeConvId)
      .then((res) => {
        if (!active) return;
        setMessages(res.messages);
        if (res.conversation.document_id) {
          setMode('document');
          setSelectedDocId(res.conversation.document_id);
        } else {
          setMode('all');
        }
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load messages.');
      })
      .finally(() => {
        if (active) setLoadingConv(false);
      });
    return () => {
      active = false;
    };
  }, [activeConvId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  async function submitQuestion(questionText: string) {
    const trimmed = questionText.trim();
    if (!trimmed || sending) return;
    if (mode === 'document' && !selectedDocId) {
      setError('Please select a PDF document first or switch to All Notes.');
      return;
    }

    setError(null);
    setSending(true);
    setInput('');

    const tempId = Date.now();
    const optimisticUser: ChatMessage = {
      id: tempId,
      conversation_id: activeConvId ?? 0,
      role: 'user',
      content: trimmed,
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimisticUser]);

    try {
      const res = await api.sendChat({
        message: trimmed,
        mode,
        document_id: mode === 'document' ? selectedDocId : null,
        conversation_id: activeConvId,
      });

      if (activeConvId !== res.conversation.id) {
        skipNextFetchConvIdRef.current = res.conversation.id;
      }
      setActiveConvId(res.conversation.id);
      const assistantWithSources: ChatMessage = {
        ...res.assistantMessage,
        sources: res.sources,
      };
      setMessages((prev) => [
        ...prev.filter((m) => m.id !== tempId),
        res.userMessage,
        assistantWithSources,
      ]);

      const convsRes = await api.listConversations(1, 30);
      setConversations(convsRes.conversations);
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      setInput(trimmed);
      setError(err instanceof Error ? err.message : 'Failed to generate answer.');
    } finally {
      setSending(false);
    }
  }

  function handleFormSubmit(e: FormEvent) {
    e.preventDefault();
    submitQuestion(input);
  }

  async function handleCopy(msg: ChatMessage) {
    try {
      await navigator.clipboard.writeText(msg.content);
      setCopiedId(msg.id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Clipboard fallback ignored
    }
  }

  async function handleDeleteConversation(convId: number) {
    try {
      await api.deleteConversation(convId);
      setConversations((prev) => prev.filter((c) => c.id !== convId));
      if (activeConvId === convId) {
        setActiveConvId(null);
        setMessages([]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete conversation.');
    }
  }

  function startNewConversation() {
    skipNextFetchConvIdRef.current = null;
    setActiveConvId(null);
    setMessages([]);
    setError(null);
  }

  const renderComposer = (centered = false) => (
    <form
      onSubmit={handleFormSubmit}
      className={`bg-white border border-[#DECDBF] rounded-2xl shadow-[0_12px_34px_rgba(23,23,20,0.07)] p-3.5 sm:p-4 transition-all focus-within:border-[#D95732] focus-within:shadow-[0_14px_38px_rgba(217,87,50,0.14)] ${
        centered ? 'w-full max-w-2xl mx-auto' : 'w-full'
      }`}
    >
      <label htmlFor="chat-question-input" className="sr-only">
        Ask a question about your workshop notes
      </label>
      <input
        id="chat-question-input"
        type="text"
        value={input}
        onChange={(e) => setInput(e.target.value)}
        placeholder={
          messages.length > 0
            ? 'Reply or ask a follow-up...'
            : 'How can I help you study today?'
        }
        disabled={sending}
        className="w-full px-1.5 py-1.5 text-[15px] bg-transparent text-[#171714] placeholder:text-[#817A72] focus:outline-none"
      />

      <div className="mt-3 pt-2.5 border-t border-[#EFE3D7] flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <div className="inline-flex items-center gap-0.5 p-0.5 bg-[#F1E5DA] border border-[#DECDBF] rounded-xl">
            <button
              type="button"
              onClick={() => setMode('all')}
              className={`px-2.5 py-1 text-xs font-medium rounded-lg transition-all whitespace-nowrap ${
                mode === 'all'
                  ? 'bg-white text-[#171714] shadow-xs'
                  : 'text-[#635D56] hover:text-[#171714]'
              }`}
            >
              All Notes ({documents.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('document');
                if (!selectedDocId && documents.length > 0) {
                  setSelectedDocId(documents[0].id);
                }
              }}
              className={`px-2.5 py-1 text-xs font-medium rounded-lg transition-all whitespace-nowrap ${
                mode === 'document'
                  ? 'bg-white text-[#171714] shadow-xs'
                  : 'text-[#635D56] hover:text-[#171714]'
              }`}
            >
              Selected PDF
            </button>
          </div>

          {mode === 'document' && (
            <select
              id="chat-doc-select"
              aria-label="Select PDF document"
              value={selectedDocId ?? ''}
              onChange={(e) => setSelectedDocId(e.target.value ? Number(e.target.value) : null)}
              className="text-xs bg-[#F7EFE7] border border-[#D9C8B8] rounded-xl px-2.5 py-1.5 text-[#171714] max-w-[200px] truncate focus:outline-none focus:border-[#D95732]"
            >
              {documents.length === 0 ? (
                <option value="">No PDFs uploaded</option>
              ) : (
                documents.map((doc) => (
                  <option key={doc.id} value={doc.id}>
                    {doc.filename} ({doc.page_count}p)
                  </option>
                ))
              )}
            </select>
          )}
        </div>

        <button
          type="submit"
          disabled={sending || !input.trim()}
          aria-label="Send question"
          className="w-9 h-9 rounded-xl bg-[#D95732] hover:bg-[#B84929] disabled:opacity-40 text-white flex items-center justify-center transition-all shrink-0 shadow-[0_4px_12px_rgba(217,87,50,0.28)]"
        >
          <ArrowUp className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>
    </form>
  );

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:h-[calc(100vh-10rem)] min-h-[540px]">
      {/* Editorial Recents Rail */}
      <aside
        className={`lg:col-span-4 xl:col-span-3 bg-white border border-[#E4D4C6] rounded-3xl p-4 shadow-[0_8px_28px_rgba(23,23,20,0.045)] flex-col max-h-[240px] lg:max-h-none lg:h-full overflow-hidden ${
          conversations.length === 0 ? 'hidden lg:flex' : 'flex'
        }`}
      >
        <button
          type="button"
          onClick={startNewConversation}
          className="w-full py-2.5 px-3 bg-[#F1E5DA] hover:bg-[#E8D8CA] border border-[#DECDBF] text-[#171714] text-xs font-medium rounded-xl flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
        >
          <MessageSquarePlus className="w-3.5 h-3.5 text-[#D95732]" aria-hidden="true" />
          <span>New Conversation</span>
        </button>

        <h3 className="mt-4 mb-2 px-1 font-mono text-[11px] uppercase tracking-[0.16em] text-[#817A72]">
          Recents
        </h3>

        <div className="flex-1 overflow-y-auto space-y-1">
          {conversations.length === 0 ? (
            <p className="px-2 py-4 font-cormorant italic text-base text-[#817A72]">
              Your study dialogues will collect here.
            </p>
          ) : (
            conversations.map((conv) => {
              const active = activeConvId === conv.id;
              return (
                <div
                  key={conv.id}
                  className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl transition-colors ${
                    active
                      ? 'bg-[#E8D8CA] text-[#171714]'
                      : 'hover:bg-[#F7EFE7] text-[#635D56]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setActiveConvId(conv.id)}
                    className="flex-1 text-left text-xs font-medium truncate py-0.5 flex items-center gap-2"
                  >
                    <MessageSquare
                      className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-[#D95732]' : 'text-[#817A72]'}`}
                      aria-hidden="true"
                    />
                    <span className="truncate">{conv.title}</span>
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete conversation ${conv.title}`}
                    onClick={() => handleDeleteConversation(conv.id)}
                    className="p-1 text-[#817A72] hover:text-[#B84929] rounded shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })
          )}
        </div>
      </aside>

      {/* Main Warm Ivory Editorial Chat Canvas */}
      <section className="lg:col-span-8 xl:col-span-9 flex flex-col min-h-[540px] lg:h-full overflow-hidden relative">
        {loadingConv ? (
          <div className="flex-1 max-w-3xl w-full mx-auto py-8 space-y-4">
            <div className="h-14 bg-white border border-[#E4D4C6] rounded-2xl animate-pulse" />
            <div className="h-28 bg-white border border-[#E4D4C6] rounded-2xl animate-pulse" />
          </div>
        ) : messages.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center px-3 py-6 relative overflow-hidden rounded-3xl bg-[#F7EFE7]/65 border border-[#E4D4C6]/80">
            {/* Subtle organic corner accent */}
            <OrganicTerracottaShape
              variant="corner"
              className="w-56 absolute -top-16 -right-14 opacity-15"
            />
            <OrganicTerracottaShape
              variant="accent"
              className="w-40 absolute -bottom-16 -left-14 opacity-15"
            />

            <div className="relative z-10 max-w-2xl w-full text-center space-y-6">
              <div className="space-y-3">
                <img
                  src="/assets/aistudio/WhatsApp_Image_2026-12-08_at_2.23.48_PM_3a26e83c.jpeg"
                  alt="PDFGPT emblem"
                  className="w-12 h-12 rounded-2xl object-cover border border-[#CBB5A1] shadow-xs mx-auto"
                />
                <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-[#B84929] font-semibold">
                  Grounded Study Dialogue
                </p>
                <h2 className="font-playfair text-3xl sm:text-4xl font-bold text-[#171714] tracking-tight leading-tight">
                  Ask your notes{' '}
                  <span className="font-cormorant italic font-semibold text-[#D95732] relative inline-block">
                    anything
                    <HandDrawnUnderline className="w-full h-3 absolute -bottom-1 left-0" />
                  </span>
                </h2>
                <p className="text-sm text-[#635D56] max-w-lg mx-auto leading-relaxed">
                  {documents.length === 0
                    ? 'Upload a workshop PDF first to start asking citation-grounded questions.'
                    : 'Every answer is anchored to your uploaded PDFs with verified page references and follow-up memory.'}
                </p>
              </div>

              <div className="relative">
                <HandDrawnArrow
                  direction="right-down"
                  color="#B84929"
                  className="hidden sm:block w-16 h-10 absolute -top-9 left-8 opacity-75"
                />
                {error && (
                  <div
                    role="alert"
                    className="max-w-2xl mx-auto mb-3 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700 text-left"
                  >
                    {error}
                  </div>
                )}

                {renderComposer(true)}
              </div>

              {documents.length > 0 && (
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  {SUGGESTED_QUESTIONS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => submitQuestion(q)}
                      className="px-3.5 py-2 text-xs text-[#635D56] hover:text-[#171714] bg-white hover:bg-[#E8D8CA] border border-[#DECDBF] rounded-xl transition-all hover:-translate-y-0.5 text-left"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : (
          <>
            {/* Editorial Message Stream */}
            <div className="flex-1 overflow-y-auto px-2 sm:px-4 py-4">
              <div className="max-w-3xl mx-auto space-y-7">
                {messages.map((msg) => {
                  const isUser = msg.role === 'user';
                  const sources = msg.sources ?? [];
                  const isExpanded = expandedSources[msg.id] ?? true;

                  if (isUser) {
                    return (
                      <div key={msg.id} className="flex justify-end">
                        <div className="max-w-[82%] bg-[#E8D8CA] border border-[#D6C2B0] text-[#171714] rounded-2xl px-4 py-3 text-[15px] leading-relaxed shadow-xs">
                          <p className="whitespace-pre-wrap">{msg.content}</p>
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div key={msg.id} className="flex items-start gap-3.5">
                      <img
                        src="/assets/aistudio/WhatsApp_Image_2026-12-08_at_2.23.48_PM_3a26e83c.jpeg"
                        alt="PDFGPT"
                        className="w-8 h-8 rounded-full object-cover border border-[#CBB5A1] mt-0.5 shrink-0"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="font-cormorant text-[18px] text-[#171714]">
                          <FormattedMessage content={msg.content} />
                        </div>

                        <div className="mt-3 flex items-center gap-4 text-xs text-[#817A72]">
                          <button
                            type="button"
                            onClick={() => handleCopy(msg)}
                            className="hover:text-[#171714] flex items-center gap-1 transition-colors"
                          >
                            {copiedId === msg.id ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                                <span>Copied</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Copy</span>
                              </>
                            )}
                          </button>

                          {sources.length > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedSources((prev) => ({
                                  ...prev,
                                  [msg.id]: !isExpanded,
                                }))
                              }
                              className="text-[#B84929] hover:underline font-medium flex items-center gap-1"
                            >
                              <span className="tabular-nums">
                                {sources.length} {sources.length === 1 ? 'source' : 'sources'}
                              </span>
                              {isExpanded ? (
                                <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                              ) : (
                                <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                              )}
                            </button>
                          )}
                        </div>

                        {sources.length > 0 && isExpanded && (
                          <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            {sources.map((src, idx) => (
                              <div
                                key={`${msg.id}-src-${idx}`}
                                className="bg-white border border-[#E4D4C6] rounded-2xl px-3.5 py-2.5 text-xs text-[#635D56] shadow-xs"
                              >
                                <p className="font-medium text-[#171714] font-mono tabular-nums truncate">
                                  {src.filename} · p. {src.pageNumber}
                                </p>
                                <p className="mt-1 text-[#817A72] line-clamp-2">{src.excerpt}</p>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}

                {sending && (
                  <div className="flex items-start gap-3.5">
                    <img
                      src="/assets/aistudio/WhatsApp_Image_2026-12-08_at_2.23.48_PM_3a26e83c.jpeg"
                      alt="PDFGPT"
                      className="w-8 h-8 rounded-full object-cover border border-[#CBB5A1] shrink-0"
                    />
                    <p className="font-cormorant italic text-base text-[#817A72] py-1">
                      Reading your workshop notes...
                    </p>
                  </div>
                )}
                <div ref={bottomRef} />
              </div>
            </div>

            {/* Bottom Anchored Composer */}
            <div className="pt-2 pb-5 px-2 sm:px-4">
              <div className="max-w-3xl mx-auto space-y-2.5">
                {error && (
                  <div
                    role="alert"
                    className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs text-red-700"
                  >
                    {error}
                  </div>
                )}

                {!sending && documents.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {QUICK_FOLLOWUPS.map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        onClick={() => submitQuestion(prompt)}
                        className="px-3 py-1 text-xs text-[#635D56] hover:text-[#171714] bg-white hover:bg-[#E8D8CA] border border-[#DECDBF] rounded-xl transition-colors whitespace-nowrap"
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                )}

                {renderComposer(false)}
              </div>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
