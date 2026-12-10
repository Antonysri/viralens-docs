"use client";

import {
  AlertCircle,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileText,
  Loader2,
  MessageSquare,
  RefreshCw,
  Trash2,
  Upload,
  XCircle,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { ChangeEvent, DragEvent, useCallback, useEffect, useRef, useState } from "react";
import { AppHeader } from "@/components/AppHeader";
import {
  ApiError,
  createChat,
  deleteDocument,
  DocumentItem,
  getMe,
  listDocuments,
  replaceDocumentVersion,
  User,
  uploadDocument,
} from "@/lib/api";

const MAX_BYTES = 20 * 1024 * 1024;

export default function DocumentsPage() {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [docs, setDocs] = useState<DocumentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [replacingId, setReplacingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DocumentItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [openingChatFor, setOpeningChatFor] = useState<string | null>(null);

  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const replaceInputRef = useRef<HTMLInputElement | null>(null);
  const pendingReplaceDocId = useRef<string | null>(null);

  const handleAuthError = useCallback(
    (err: unknown) => {
      if (err instanceof ApiError && err.status === 401) {
        router.replace("/login?expired=1");
        return true;
      }
      return false;
    },
    [router]
  );

  const refreshDocuments = useCallback(async () => {
    try {
      const list = await listDocuments();
      setDocs(list);
    } catch (err) {
      if (!handleAuthError(err)) {
        setError(err instanceof Error ? err.message : "Failed to load documents.");
      }
    }
  }, [handleAuthError]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const me = await getMe();
        if (cancelled) return;
        setUser(me);
        const list = await listDocuments();
        if (cancelled) return;
        setDocs(list);
      } catch (err) {
        if (!cancelled && !handleAuthError(err)) {
          setError(err instanceof Error ? err.message : "Failed to load workspace.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [handleAuthError]);

  // Poll every 3 seconds while any document is queued or processing.
  useEffect(() => {
    const hasActiveJob = docs.some(
      (d) => d.latest_status === "queued" || d.latest_status === "processing"
    );
    if (!hasActiveJob) return;

    const timer = setInterval(() => {
      void refreshDocuments();
    }, 3000);
    return () => clearInterval(timer);
  }, [docs, refreshDocuments]);

  function validateFileClient(file: File): string | null {
    if (file.type && file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
      return "Only PDF files are supported.";
    }
    if (file.size > MAX_BYTES) {
      return "File exceeds the 20 MB maximum size.";
    }
    if (file.size === 0) {
      return "File is empty.";
    }
    return null;
  }

  async function processUpload(file: File) {
    const validationError = validateFileClient(file);
    if (validationError) {
      setError(validationError);
      return;
    }
    setError(null);
    setUploading(true);
    try {
      await uploadDocument(file);
      await refreshDocuments();
    } catch (err) {
      if (!handleAuthError(err)) {
        setError(err instanceof Error ? err.message : "Upload failed.");
      }
    } finally {
      setUploading(false);
      if (uploadInputRef.current) uploadInputRef.current.value = "";
    }
  }

  function handleUploadInputChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) void processUpload(file);
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void processUpload(file);
  }

  function triggerReplace(docId: string) {
    pendingReplaceDocId.current = docId;
    replaceInputRef.current?.click();
  }

  async function handleReplaceFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    const docId = pendingReplaceDocId.current;
    if (replaceInputRef.current) replaceInputRef.current.value = "";
    pendingReplaceDocId.current = null;
    if (!file || !docId) return;

    const validationError = validateFileClient(file);
    if (validationError) {
      setError(validationError);
      return;
    }

    setError(null);
    setReplacingId(docId);
    try {
      await replaceDocumentVersion(docId, file);
      await refreshDocuments();
    } catch (err) {
      if (!handleAuthError(err)) {
        setError(err instanceof Error ? err.message : "Failed to upload new version.");
      }
    } finally {
      setReplacingId(null);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    setError(null);
    try {
      await deleteDocument(deleteTarget.id);
      setDeleteTarget(null);
      await refreshDocuments();
    } catch (err) {
      if (!handleAuthError(err)) {
        setError(err instanceof Error ? err.message : "Delete failed.");
      }
    } finally {
      setDeleting(false);
    }
  }

  async function handleAskInChat(docId: string) {
    setOpeningChatFor(docId);
    try {
      const chat = await createChat();
      router.push(`/chat/${chat.id}`);
    } catch (err) {
      if (!handleAuthError(err)) {
        setError(err instanceof Error ? err.message : "Could not open chat.");
      }
      setOpeningChatFor(null);
    }
  }

  if (loading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC]">
        <div className="flex items-center gap-2.5 text-sm text-slate-600">
          <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
          Loading documents...
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#F8FAFC] text-slate-900">
      <AppHeader email={user.email} />

      <main className="page-container page-shell flex-1">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">Document Library</h1>
            <p className="mt-1 text-sm text-slate-600">
              Upload private PDFs (max 20 MB, 50 pages). Only ready versions are searched when you
              ask questions.
            </p>
          </div>
          <button
            type="button"
            onClick={() => handleAskInChat("top")}
            disabled={openingChatFor !== null}
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-blue-700 disabled:opacity-60"
          >
            <MessageSquare className="h-4 w-4" />
            Ask Questions
          </button>
        </div>

        {error && (
          <div className="mt-4 flex items-start justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-800">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={() => setError(null)}
              className="text-xs font-semibold text-rose-700 hover:underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Upload Dropzone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={handleDrop}
          className={`mt-5 rounded-2xl border-2 border-dashed p-5 text-center transition sm:p-6 ${
            dragActive
              ? "border-blue-500 bg-blue-50/70"
              : "border-slate-300 bg-white hover:border-slate-400"
          }`}
        >
          <input
            ref={uploadInputRef}
            type="file"
            accept="application/pdf,.pdf"
            onChange={handleUploadInputChange}
            className="hidden"
          />
          <input
            ref={replaceInputRef}
            type="file"
            accept="application/pdf,.pdf"
            onChange={handleReplaceFileChange}
            className="hidden"
          />

          <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
            {uploading ? (
              <Loader2 className="h-5 w-5 animate-spin" />
            ) : (
              <Upload className="h-5 w-5" />
            )}
          </div>
          <p className="mt-2.5 text-sm font-semibold text-slate-900">
            {uploading ? "Uploading and validating PDF..." : "Drop a PDF here, or browse to upload"}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Supports multi-page tables and footnotes · Max 20 MB · Max 50 pages · 50 MB / 15 docs per account
          </p>
          <button
            type="button"
            disabled={uploading}
            onClick={() => uploadInputRef.current?.click()}
            className="mt-3.5 inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 shadow-2xs transition hover:bg-slate-50 disabled:opacity-50"
          >
            Choose PDF file
          </button>
        </div>

        {/* Document List */}
        <section className="mt-6">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Your Documents ({docs.length})
            </h2>
          </div>

          {docs.length === 0 ? (
            <div className="mt-3 rounded-2xl border border-slate-200 bg-white p-7 text-center sm:p-8">
              <FileText className="mx-auto h-7 w-7 text-slate-400" />
              <p className="mt-2.5 text-sm font-semibold text-slate-900">No documents uploaded yet</p>
              <p className="mt-1 text-xs text-slate-500">
                Upload your first PDF above to extract pages and start asking cited questions.
              </p>
            </div>
          ) : (
            <div className="mt-3 space-y-3">
              {docs.map((doc) => {
                const isProcessingNewVersion =
                  doc.active_version_number !== null &&
                  (doc.latest_status === "queued" || doc.latest_status === "processing");

                return (
                  <div
                    key={doc.id}
                    className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs transition hover:border-slate-300 sm:p-5"
                  >
                    <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <FileText className="h-4.5 w-4.5 shrink-0 text-blue-600" />
                          <h3 className="truncate text-sm font-semibold text-slate-900">
                            {doc.name}
                          </h3>
                          <StatusBadge
                            status={doc.latest_status}
                            activeVersion={doc.active_version_number}
                            latestVersion={doc.latest_version_number}
                          />
                        </div>

                        {isProcessingNewVersion && (
                          <p className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800">
                            <Clock className="h-3.5 w-3.5 shrink-0" />
                            New version processing; answers use the old one (v
                            {doc.active_version_number}).
                          </p>
                        )}

                        {doc.latest_status === "failed" && doc.latest_error && (
                          <p className="mt-2 flex items-start gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs text-rose-800">
                            <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600" />
                            <span>
                              v{doc.latest_version_number} failed: {doc.latest_error}
                              {doc.active_version_number !== null
                                ? ` (v${doc.active_version_number} remains active)`
                                : ""}
                            </span>
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {doc.active_version_id && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleAskInChat(doc.id)}
                              disabled={openingChatFor !== null}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 transition hover:bg-blue-100"
                            >
                              <MessageSquare className="h-3.5 w-3.5" />
                              Ask
                            </button>
                            <a
                              href={`/api/documents/${doc.id}/file`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
                            >
                              Open PDF
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          </>
                        )}

                        <button
                          type="button"
                          onClick={() => triggerReplace(doc.id)}
                          disabled={replacingId === doc.id}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
                        >
                          {replacingId === doc.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <RefreshCw className="h-3.5 w-3.5" />
                          )}
                          Upload new version
                        </button>

                        <button
                          type="button"
                          onClick={() => setDeleteTarget(doc)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-xs font-medium text-rose-700 transition hover:bg-rose-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Delete
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </main>

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <h3 className="text-base font-bold text-slate-900">Delete &ldquo;{deleteTarget.name}&rdquo;?</h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              This permanently deletes the PDF file, all extracted versions and vector chunks, and
              any chat answers citing this document. This action cannot be undone.
            </p>
            <div className="mt-6 flex justify-end gap-2.5">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={confirmDelete}
                className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
              >
                {deleting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Delete permanently
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function StatusBadge({
  status,
  activeVersion,
  latestVersion,
}: {
  status: DocumentItem["latest_status"];
  activeVersion: number | null;
  latestVersion: number;
}) {
  if (status === "ready") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
        <CheckCircle2 className="h-3 w-3" />
        Ready · v{activeVersion ?? latestVersion}
      </span>
    );
  }
  if (status === "processing" || status === "queued") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
        <Loader2 className="h-3 w-3 animate-spin" />
        {status === "queued" ? "Queued" : "Processing"} · v{latestVersion}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-rose-700">
      <XCircle className="h-3 w-3" />
      Failed · v{latestVersion}
    </span>
  );
}
