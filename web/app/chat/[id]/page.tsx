"use client";

import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  FileText,
  Loader2,
  MessageSquarePlus,
  PanelLeft,
  Send,
  ShieldCheck,
  X,
} from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { FormEvent, KeyboardEvent, useCallback, useEffect, useRef, useState } from "react";
import { AppHeader } from "@/components/AppHeader";
import { SafeMarkdown } from "@/components/SafeMarkdown";
import { SourceCard } from "@/components/SourceCard";
import {
  ApiError,
  askQuestion,
  ChatItem,
  createChat,
  DocumentItem,
  getChatMessages,
  getMe,
  listChats,
  listDocuments,
  MessageItem,
  User,
} from "@/lib/api";

const REFUSAL_TEXT = "I couldn't find this in your documents.";

export default function ChatDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const chatId = params.id;

  const [user, setUser] = useState<User | null>(null);
  const [chats, setChats] = useState<ChatItem[]>([]);
  const [docs, setDocs] = useState<DocumentItem[]>([]);
  const [messages, setMessages] = useState<MessageItem[]>([]);
  const [chatTitle, setChatTitle] = useState("New conversation");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [creatingChat, setCreatingChat] = useState(false);
  const [question, setQuestion] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const bottomRef = useRef<HTMLDivElement | null>(null);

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

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [me, chatList, docList, thread] = await Promise.all([
          getMe(),
          listChats(),
          listDocuments(),
          getChatMessages(chatId),
        ]);
        if (cancelled) return;
        setUser(me);
        setChats(chatList);
        setDocs(docList);
        setChatTitle(thread.chat.title);
        setMessages(thread.messages);
      } catch (err) {
        if (!cancelled && !handleAuthError(err)) {
          setError(err instanceof Error ? err.message : "Unable to load conversation.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [chatId, handleAuthError]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sending]);

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const onChange = (e: MediaQueryListEvent) => {
      if (e.matches) setSidebarOpen(false);
    };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  async function handleNewChat() {
    setCreatingChat(true);
    try {
      const created = await createChat();
      setSidebarOpen(false);
      router.push(`/chat/${created.id}`);
    } catch (err) {
      if (!handleAuthError(err)) {
        setError(err instanceof Error ? err.message : "Could not create chat.");
      }
    } finally {
      setCreatingChat(false);
    }
  }

  async function submitQuestion() {
    const trimmed = question.trim();
    if (!trimmed || sending) return;

    setError(null);
    setSending(true);
    try {
      const res = await askQuestion(chatId, trimmed);
      setQuestion("");
      setMessages((prev) => [...prev, res.userMessage, res.assistantMessage]);
      const updatedChats = await listChats();
      setChats(updatedChats);
      const current = updatedChats.find((c) => c.id === chatId);
      if (current) setChatTitle(current.title);
    } catch (err) {
      if (!handleAuthError(err)) {
        setError(err instanceof Error ? err.message : "Failed to send question.");
      }
    } finally {
      setSending(false);
    }
  }

  function handleFormSubmit(e: FormEvent) {
    e.preventDefault();
    void submitQuestion();
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void submitQuestion();
    }
  }

  if (loading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC]">
        <div className="flex items-center gap-2.5 text-sm text-slate-600">
          <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
          Loading Q&amp;A workspace...
        </div>
      </div>
    );
  }

  const readyDocs = docs.filter((d) => d.active_version_id !== null);

  return (
    <div className="flex h-dvh flex-col bg-[#F8FAFC] text-slate-900">
      <AppHeader email={user.email} />

      <div className="page-container flex min-h-0 flex-1 px-0 lg:px-6 lg:py-4">
        <div className="flex min-h-0 w-full flex-1 bg-white lg:overflow-hidden lg:rounded-2xl lg:border lg:border-slate-200 lg:shadow-2xs">
          {/* Mobile sidebar backdrop */}
          {sidebarOpen && (
            <button
              type="button"
              aria-label="Close conversations backdrop"
              onClick={() => setSidebarOpen(false)}
              className="fixed inset-x-0 top-14 bottom-0 z-40 bg-slate-900/35 lg:hidden"
            />
          )}

          {/* Sidebar: Chats + Document Scope */}
          <aside
            className={`fixed top-14 bottom-0 left-0 z-50 flex w-72 flex-col border-r border-slate-200 bg-white transition-transform duration-200 lg:static lg:z-auto lg:translate-x-0 lg:transition-none ${
              sidebarOpen ? "translate-x-0" : "-translate-x-full"
            }`}
          >
            <div className="flex items-center justify-between border-b border-slate-200 p-3.5">
              <button
                type="button"
                onClick={handleNewChat}
                disabled={creatingChat}
                className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white shadow-2xs transition hover:bg-blue-700 disabled:opacity-60"
              >
                <MessageSquarePlus className="h-4 w-4" />
                New conversation
              </button>
              <button
                type="button"
                onClick={() => setSidebarOpen(false)}
                className="ml-2 rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 lg:hidden"
                aria-label="Close sidebar"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-3">
              <p className="px-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Conversations
              </p>
              <div className="mt-1.5 space-y-1">
                {chats.map((c) => {
                  const active = c.id === chatId;
                  return (
                    <Link
                      key={c.id}
                      href={`/chat/${c.id}`}
                      onClick={() => setSidebarOpen(false)}
                      className={`block truncate rounded-lg px-3 py-2 text-xs font-medium transition ${
                        active
                          ? "bg-blue-50 text-blue-700"
                          : "text-slate-700 hover:bg-slate-100"
                      }`}
                    >
                      {c.title}
                    </Link>
                  );
                })}
              </div>

              <div className="mt-5 border-t border-slate-100 pt-3.5">
                <div className="flex items-center justify-between px-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Active PDFs ({readyDocs.length})
                  </p>
                  <Link
                    href="/documents"
                    className="text-[11px] font-semibold text-blue-600 hover:underline"
                  >
                    Manage
                  </Link>
                </div>
                {readyDocs.length === 0 ? (
                  <p className="mt-2 px-2 text-xs text-slate-500">
                    No ready documents yet.{" "}
                    <Link href="/documents" className="font-medium text-blue-600 hover:underline">
                      Upload a PDF
                    </Link>
                    .
                  </p>
                ) : (
                  <ul className="mt-2 space-y-1">
                    {readyDocs.map((d) => (
                      <li
                        key={d.id}
                        className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-slate-700"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                        <span className="flex-1 truncate">{d.name}</span>
                        <span className="font-mono text-[10px] text-slate-400">
                          v{d.active_version_number}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </aside>

          {/* Main Chat Canvas */}
          <section className="flex min-h-0 min-w-0 flex-1 flex-col bg-[#F8FAFC]/50">
            {/* Sub-header */}
            <div className="flex h-12 shrink-0 items-center justify-between border-b border-slate-200 bg-white px-4 sm:px-5">
              <div className="flex min-w-0 items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setSidebarOpen(true)}
                  className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 lg:hidden"
                  aria-label="Open conversations"
                >
                  <PanelLeft className="h-4 w-4" />
                </button>
                <h1 className="truncate text-sm font-semibold text-slate-900">{chatTitle}</h1>
              </div>
              <Link
                href="/documents"
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <FileText className="h-3.5 w-3.5 text-blue-600" />
                <span className="hidden sm:inline">Manage PDFs</span>
                <span className="sm:hidden">PDFs</span>
              </Link>
            </div>

            {/* Messages */}
            <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-5 sm:py-5">
              <div className="mx-auto max-w-3xl space-y-4">
                {messages.length === 0 && !sending && (
                  <div className="rounded-2xl border border-slate-200 bg-white p-5 text-center shadow-2xs sm:p-6">
                    <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                      <ShieldCheck className="h-5 w-5" />
                    </div>
                    <h2 className="mt-2.5 text-base font-semibold text-slate-900">
                      Ask a question backed by verified evidence
                    </h2>
                    <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-slate-600">
                      Answers only include claims whose exact quote and numbers appear verbatim in
                      your active PDFs. If a fact isn&apos;t present, the system refuses rather than
                      guessing.
                    </p>
                  </div>
                )}

                {messages.map((msg) =>
                  msg.role === "user" ? (
                    <div key={msg.id} className="flex justify-end">
                      <div className="max-w-[85%] rounded-2xl rounded-tr-sm bg-blue-600 px-4 py-2.5 text-sm leading-relaxed text-white shadow-xs sm:max-w-[75%]">
                        {msg.content}
                      </div>
                    </div>
                  ) : (
                    <div
                      key={msg.id}
                      className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs sm:p-5"
                    >
                      {/* Status Badges */}
                      <div className="mb-2.5 flex flex-wrap items-center gap-2">
                        {msg.content === REFUSAL_TEXT ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                            No evidence found
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                            <ShieldCheck className="h-3.5 w-3.5" />
                            Verified from documents
                          </span>
                        )}

                        {msg.outdated && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                            <AlertTriangle className="h-3.5 w-3.5" />
                            Outdated · cited document updated
                          </span>
                        )}

                        {msg.incomplete && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800">
                            Partial answer · unverified claims omitted
                          </span>
                        )}
                      </div>

                      <SafeMarkdown content={msg.content} />

                      {msg.citations.length > 0 && (
                        <div className="mt-4 border-t border-slate-100 pt-3.5">
                          <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
                            Verified Sources ({msg.citations.length})
                          </p>
                          <div className="grid gap-3 md:grid-cols-2">
                            {msg.citations.map((cit, idx) => (
                              <SourceCard key={cit.id} citation={cit} index={idx} />
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )
                )}

                {sending && (
                  <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-600 shadow-2xs">
                    <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
                    Searching active documents and verifying quotes...
                  </div>
                )}

                <div ref={bottomRef} />
              </div>
            </div>

            {/* Error Banner */}
            {error && (
              <div className="mx-auto mb-2 w-full max-w-3xl px-4 sm:px-5">
                <div className="flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
                  <div className="flex items-center gap-2">
                    <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
                    <span>{error}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setError(null)}
                    className="font-semibold hover:underline"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            )}

            {/* Composer */}
            <div className="border-t border-slate-200 bg-white px-4 py-3 sm:px-5">
              <form onSubmit={handleFormSubmit} className="mx-auto flex max-w-3xl items-end gap-2.5">
                <textarea
                  rows={1}
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder={
                    readyDocs.length === 0
                      ? "Upload a PDF first, then ask..."
                      : "Ask a question about your PDFs..."
                  }
                  disabled={sending}
                  className="max-h-36 min-h-[44px] flex-1 resize-none rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm leading-5 text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:ring-2 focus:ring-blue-100 focus:outline-none disabled:bg-slate-50"
                />
                <button
                  type="submit"
                  disabled={sending || !question.trim()}
                  className="inline-flex h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white shadow-xs transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Send className="h-4 w-4" />
                  <span className="hidden sm:inline">Ask</span>
                </button>
              </form>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
