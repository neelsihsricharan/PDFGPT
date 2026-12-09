import { useCallback, useEffect, useRef, useState, type DragEvent } from 'react';
import {
  CheckCircle2,
  ClipboardCheck,
  FileText,
  Layers,
  MessageSquare,
  Search,
  Trash2,
  Upload,
  XCircle,
} from 'lucide-react';
import { api } from '../api/client';
import type { WorkshopDocument } from '../types';
import {
  EditorialSectionHeader,
  HandDrawnArrow,
  OrganicTerracottaShape,
} from './EditorialArt';

interface UploadQueueItem {
  id: string;
  filename: string;
  fileSize: number;
  status: 'queued' | 'uploading' | 'ready' | 'failed';
  pageCount?: number;
  error?: string;
}

const MAX_PDF_BYTES = 20 * 1024 * 1024;

export function DocumentsView({
  focusUpload = false,
  onSelectForChat,
  onSelectForFlashcards,
  onSelectForQuiz,
}: {
  focusUpload?: boolean;
  onSelectForChat: (docId: number) => void;
  onSelectForFlashcards: (docId: number) => void;
  onSelectForQuiz: (docId: number) => void;
}) {
  const [documents, setDocuments] = useState<WorkshopDocument[]>([]);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [uploadingCount, setUploadingCount] = useState(0);
  const [uploadQueue, setUploadQueue] = useState<UploadQueueItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const searchRef = useRef(search);
  searchRef.current = search;

  const loadDocuments = useCallback(async (query: string) => {
    setLoading(true);
    try {
      const res = await api.listDocuments(query);
      setDocuments(res.documents);
      setTotal(res.total);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch documents.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDocuments(search);
  }, [loadDocuments, search]);

  async function handleFiles(fileList: FileList | File[] | null) {
    if (!fileList || fileList.length === 0) return;
    const incoming = Array.from(fileList);
    if (fileInputRef.current) fileInputRef.current.value = '';

    setError(null);
    setSuccessMsg(null);

    const newItems: Array<{ queueItem: UploadQueueItem; file?: File }> = incoming.map((file, idx) => {
      const id = `${Date.now()}-${idx}-${file.name}`;
      if (!file.name.toLowerCase().endsWith('.pdf')) {
        return {
          queueItem: {
            id,
            filename: file.name,
            fileSize: file.size,
            status: 'failed',
            error: 'Not a .pdf file (skipped)',
          },
        };
      }
      if (file.size === 0) {
        return {
          queueItem: {
            id,
            filename: file.name,
            fileSize: file.size,
            status: 'failed',
            error: 'PDF file is empty',
          },
        };
      }
      if (file.size > MAX_PDF_BYTES) {
        return {
          queueItem: {
            id,
            filename: file.name,
            fileSize: file.size,
            status: 'failed',
            error: 'Exceeds 20 MB per-file limit',
          },
        };
      }
      return {
        queueItem: {
          id,
          filename: file.name,
          fileSize: file.size,
          status: 'queued',
        },
        file,
      };
    });

    setUploadQueue((prev) => [...newItems.map((n) => n.queueItem), ...prev].slice(0, 30));

    const validEntries = newItems.filter(
      (item): item is { queueItem: UploadQueueItem; file: File } => Boolean(item.file),
    );
    if (validEntries.length === 0) {
      setError('No valid PDF files selected. Please choose one or more .pdf files up to 20 MB each.');
      return;
    }

    setUploadingCount((c) => c + validEntries.length);

    let succeeded = 0;
    const batchErrors: string[] = [];
    let cursor = 0;
    const concurrency = Math.min(2, validEntries.length);

    async function processNext(): Promise<void> {
      while (cursor < validEntries.length) {
        const entry = validEntries[cursor++];
        setUploadQueue((prev) =>
          prev.map((q) => (q.id === entry.queueItem.id ? { ...q, status: 'uploading' } : q)),
        );

        try {
          const res = await api.uploadDocuments([entry.file]);
          const uploadedDoc = res.documents[0];
          if (uploadedDoc) {
            succeeded += 1;
            setUploadQueue((prev) =>
              prev.map((q) =>
                q.id === entry.queueItem.id
                  ? { ...q, status: 'ready', pageCount: uploadedDoc.page_count }
                  : q,
              ),
            );
          } else {
            const errMsg = res.errors?.[0]?.error || 'Processing failed';
            batchErrors.push(`${entry.file.name}: ${errMsg}`);
            setUploadQueue((prev) =>
              prev.map((q) =>
                q.id === entry.queueItem.id ? { ...q, status: 'failed', error: errMsg } : q,
              ),
            );
          }
        } catch (err) {
          const errMsg = err instanceof Error ? err.message : 'Upload failed';
          batchErrors.push(`${entry.file.name}: ${errMsg}`);
          setUploadQueue((prev) =>
            prev.map((q) =>
              q.id === entry.queueItem.id ? { ...q, status: 'failed', error: errMsg } : q,
            ),
          );
        } finally {
          setUploadingCount((c) => Math.max(0, c - 1));
        }
      }
    }

    await Promise.all(Array.from({ length: concurrency }, () => processNext()));
    await loadDocuments(searchRef.current);

    if (succeeded > 0) {
      setSuccessMsg(
        `Processed ${succeeded} ${succeeded === 1 ? 'document' : 'documents'} and indexed into your private vector store.`,
      );
    }
    if (batchErrors.length > 0) {
      setError(batchErrors.join('; '));
    }
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragActive(false);
    handleFiles(e.dataTransfer.files);
  }

  async function handleDelete(doc: WorkshopDocument) {
    setError(null);
    try {
      await api.deleteDocument(doc.id);
      setDocuments((prev) => prev.filter((d) => d.id !== doc.id));
      setTotal((prev) => Math.max(0, prev - 1));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete document.');
    }
  }

  const uploading = uploadingCount > 0;

  return (
    <div className="space-y-7">
      <EditorialSectionHeader
        index="02"
        kicker="Document Vault"
        title={focusUpload ? 'Upload your' : 'Curate your'}
        italicWord="notes"
        subtitle="Add single or multi-file PDF bundles up to 20 MB each. Every page is indexed with private source citations."
      />

      {/* Asymmetrical 5/7 Studio Split: Upload Atelier & Library */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Upload Dropzone */}
        <section className="xl:col-span-5 relative overflow-hidden bg-[#E8D8CA] border border-[#D7C4B4] rounded-3xl p-6 sm:p-7">
          <OrganicTerracottaShape
            variant="corner"
            className="w-44 absolute -top-12 -right-12 opacity-20"
          />

          <div className="relative z-10 flex items-start justify-between gap-2 mb-4">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#B84929] font-semibold">
                Batch Ingestion
              </p>
              <h3 className="mt-1 font-playfair text-2xl font-bold text-[#171714]">
                {focusUpload ? 'Upload Workshop PDFs' : 'Add Workshop Notes'}
              </h3>
              <p className="text-xs text-[#635D56] mt-1 leading-relaxed">
                Select or drag multiple PDF files at once. Page numbers stay anchored for citations.
              </p>
            </div>
            <HandDrawnArrow
              direction="left-down"
              color="#B84929"
              className="w-14 h-10 shrink-0 hidden sm:block"
            />
          </div>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={handleDrop}
            className={`relative z-10 border-2 border-dashed rounded-2xl p-7 text-center transition-colors ${
              dragActive
                ? 'border-[#D95732] bg-[#F7EFE7]'
                : 'border-[#CBB6A4] bg-[#FFFFFF]'
            }`}
          >
            <span className="editorial-tile inline-flex p-3.5 rounded-2xl text-[#D95732]">
              <Upload className="w-6 h-6" aria-hidden="true" />
            </span>
            <p className="mt-3 text-sm font-medium text-[#171714]">
              Drag and drop one or multiple PDF workshop notes here
            </p>
            <p className="mt-1 text-xs text-[#635D56]">
              Hold Ctrl/Cmd or Shift to select multiple PDFs · Private to your student account
            </p>

            <input
              ref={fileInputRef}
              id="pdf-file-input"
              type="file"
              accept=".pdf,application/pdf"
              multiple
              onChange={(e) => handleFiles(e.target.files)}
              className="sr-only"
            />
            <label
              htmlFor="pdf-file-input"
              className="mt-5 inline-flex items-center gap-2 px-5 py-2.5 editorial-btn-primary text-sm font-medium rounded-xl cursor-pointer"
            >
              <span>
                {uploading
                  ? `Processing ${uploadingCount} ${uploadingCount === 1 ? 'PDF' : 'PDFs'}...`
                  : 'Select PDF Files'}
              </span>
            </label>
          </div>

          {uploadQueue.length > 0 && (
            <div className="relative z-10 mt-4 border border-[#D7C4B4] rounded-2xl divide-y divide-[#E4D4C6] overflow-hidden bg-white">
              <div className="px-4 py-2.5 bg-[#F7EFE7] flex items-center justify-between text-xs font-medium text-[#635D56]">
                <span>Batch Upload Progress ({uploadQueue.length})</span>
                {!uploading && (
                  <button
                    type="button"
                    onClick={() => setUploadQueue([])}
                    className="text-[#635D56] hover:text-[#171714]"
                  >
                    Clear
                  </button>
                )}
              </div>
              {uploadQueue.map((item) => (
                <div
                  key={item.id}
                  className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs bg-white"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-[#171714] truncate">{item.filename}</p>
                    <p className="text-[#817A72] font-mono tabular-nums">
                      {(item.fileSize / 1024).toFixed(1)} KB
                    </p>
                  </div>
                  <div className="shrink-0">
                    {item.status === 'queued' && (
                      <span className="text-[#817A72]">Queued</span>
                    )}
                    {item.status === 'uploading' && (
                      <span className="text-[#B84929] font-medium">Indexing pages...</span>
                    )}
                    {item.status === 'ready' && (
                      <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        Ready ({item.pageCount ?? 0}p)
                      </span>
                    )}
                    {item.status === 'failed' && (
                      <span className="inline-flex items-center gap-1 text-red-700 font-medium">
                        <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                        {item.error || 'Failed'}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="relative z-10 mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
            >
              {error}
            </div>
          )}
          {successMsg && (
            <div className="relative z-10 mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
              {successMsg}
            </div>
          )}
        </section>

        {/* Document Library List */}
        <section className="xl:col-span-7 editorial-card rounded-3xl p-6 sm:p-7">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-[#E4D4C6]">
            <div>
              <h3 className="font-playfair text-2xl font-bold text-[#171714]">
                My Documents{' '}
                <span className="text-[#817A72] font-mono text-lg font-normal tabular-nums">
                  ({total})
                </span>
              </h3>
              <p className="text-xs text-[#635D56] mt-0.5">
                Launch scoped Q&amp;A, recall flashcards, or a practice quiz straight from any PDF.
              </p>
            </div>

            <div className="relative w-full sm:w-64">
              <Search
                className="w-4 h-4 text-[#817A72] absolute left-3.5 top-1/2 -translate-y-1/2 z-10 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Search documents"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search PDFs..."
                className="w-full pl-10 pr-3 py-2 text-sm editorial-input rounded-xl text-[#171714] placeholder:text-[#817A72]"
              />
            </div>
          </div>

          {loading ? (
            <div className="py-8 space-y-3">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-16 bg-[#F7EFE7] rounded-2xl animate-pulse" />
              ))}
            </div>
          ) : documents.length === 0 ? (
            <div className="py-12 text-center">
              <span className="editorial-tile inline-flex p-3.5 rounded-2xl text-[#D95732]">
                <FileText className="w-7 h-7" aria-hidden="true" />
              </span>
              <p className="mt-3 font-cormorant italic text-xl text-[#171714]">
                {search ? 'No documents match your search.' : 'Your library awaits its first volume.'}
              </p>
              <p className="mt-1 text-xs text-[#635D56]">
                {search
                  ? 'Try clearing your filter query.'
                  : 'Upload a workshop PDF on the left to unlock chat, flashcards, and mind maps.'}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#E4D4C6]">
              {documents.map((doc) => (
                <div
                  key={doc.id}
                  className="py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 group"
                >
                  <div className="flex items-start gap-3.5 min-w-0">
                    <span className="editorial-tile p-2.5 rounded-xl text-[#D95732] shrink-0">
                      <FileText className="w-4 h-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#171714] truncate group-hover:text-[#B84929] transition-colors">
                        {doc.filename}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#635D56] tabular-nums">
                        <span className="font-mono">{doc.page_count}p</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">{(doc.file_size / 1024).toFixed(1)} KB</span>
                        <span aria-hidden="true">·</span>
                        <span>{new Date(doc.upload_date).toLocaleDateString()}</span>
                        <span aria-hidden="true">·</span>
                        {doc.processing_status === 'ready' ? (
                          <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                            Ready
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-red-700 font-medium">
                            <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                            Failed
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={doc.processing_status !== 'ready'}
                      onClick={() => onSelectForChat(doc.id)}
                      className="px-3 py-1.5 text-xs font-medium text-[#B84929] editorial-btn-secondary rounded-lg flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Chat</span>
                    </button>
                    <button
                      type="button"
                      disabled={doc.processing_status !== 'ready'}
                      onClick={() => onSelectForFlashcards(doc.id)}
                      className="px-3 py-1.5 text-xs font-medium text-[#171714] editorial-btn-secondary rounded-lg flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <Layers className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Flashcards</span>
                    </button>
                    <button
                      type="button"
                      disabled={doc.processing_status !== 'ready'}
                      onClick={() => onSelectForQuiz(doc.id)}
                      className="px-3 py-1.5 text-xs font-medium text-[#171714] editorial-btn-secondary rounded-lg flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <ClipboardCheck className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Quiz</span>
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete ${doc.filename}`}
                      onClick={() => handleDelete(doc)}
                      className="p-2 text-[#817A72] hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
