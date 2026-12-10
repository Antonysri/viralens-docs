export interface User {
  id: string;
  email: string;
}

export interface DocumentItem {
  id: string;
  name: string;
  active_version_id: string | null;
  active_version_number: number | null;
  latest_version_number: number;
  latest_status: "queued" | "processing" | "ready" | "failed";
  latest_error: string | null;
  latest_attempts: number;
  created_at: string;
}

export interface ChatItem {
  id: string;
  title: string;
  created_at: string;
}

export interface CitationItem {
  id: number;
  documentId: string;
  documentName: string;
  versionNumber: number;
  page: number;
  quote: string;
}

export interface MessageItem {
  id: string;
  role: "user" | "assistant";
  content: string;
  outdated: boolean;
  incomplete: boolean;
  createdAt: string;
  citations: CitationItem[];
}

export class ApiError extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, {
    ...init,
    credentials: "include",
  });

  if (res.status === 204) {
    return undefined as T;
  }

  let data: Record<string, unknown> = {};
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch {
    // Non-JSON response fallback
  }

  if (!res.ok) {
    const message =
      typeof data.error === "string"
        ? data.error
        : `Request failed with status ${res.status}`;
    const code = typeof data.code === "string" ? data.code : "REQUEST_FAILED";
    throw new ApiError(res.status, code, message);
  }

  return data as T;
}

export async function signup(email: string, password: string): Promise<User> {
  const data = await request<{ user: User }>("/auth/signup", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  return data.user;
}

export async function login(email: string, password: string): Promise<User> {
  const data = await request<{ user: User }>("/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  return data.user;
}

export async function logout(): Promise<void> {
  await request<void>("/auth/logout", { method: "POST" });
}

export async function getMe(): Promise<User> {
  const data = await request<{ user: User }>("/auth/me");
  return data.user;
}

export async function listDocuments(): Promise<DocumentItem[]> {
  const data = await request<{ documents: DocumentItem[] }>("/documents");
  return data.documents;
}

export async function uploadDocument(file: File): Promise<void> {
  const form = new FormData();
  form.append("file", file);
  await request("/documents", {
    method: "POST",
    body: form,
  });
}

export async function replaceDocumentVersion(documentId: string, file: File): Promise<void> {
  const form = new FormData();
  form.append("file", file);
  await request(`/documents/${documentId}/versions`, {
    method: "POST",
    body: form,
  });
}

export async function deleteDocument(documentId: string): Promise<void> {
  await request<void>(`/documents/${documentId}`, {
    method: "DELETE",
  });
}

export async function listChats(): Promise<ChatItem[]> {
  const data = await request<{ chats: ChatItem[] }>("/chats");
  return data.chats;
}

export async function createChat(): Promise<ChatItem> {
  const data = await request<{ chat: ChatItem }>("/chats", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({}),
  });
  return data.chat;
}

export async function getChatMessages(
  chatId: string
): Promise<{ chat: ChatItem; messages: MessageItem[] }> {
  return request<{ chat: ChatItem; messages: MessageItem[] }>(
    `/chats/${chatId}/messages`
  );
}

export async function askQuestion(
  chatId: string,
  question: string
): Promise<{ userMessage: MessageItem; assistantMessage: MessageItem }> {
  return request<{ userMessage: MessageItem; assistantMessage: MessageItem }>(
    `/chats/${chatId}/messages`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question }),
    }
  );
}
