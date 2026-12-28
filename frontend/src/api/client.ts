import type {
  AskResponse,
  AuthResponse,
  ConversationDetail,
  ConversationListItem,
  DashboardSummary,
  DocumentChunkItem,
  DocumentComparisonResponse,
  DocumentIntelligence,
  HybridSearchResponse,
  LegalDocumentDetail,
  LegalDocumentSummary,
  LegalDocumentType,
  ReadinessResponse,
  SearchMode,
  User
} from '../types/api';

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/$/, '');
const TOKEN_STORAGE_KEY = 'lexisearch_token';

export class ApiError extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(message: string, status: number, code = 'API_ERROR') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setStoredToken(token: string | null): void {
  if (token) {
    localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
  }
}

async function request<T>(
  path: string,
  init: RequestInit & { timeoutMs?: number } = {}
): Promise<T> {
  const { timeoutMs, ...fetchInit } = init;
  const token = getStoredToken();
  const headers = new Headers(fetchInit.headers);

  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (!(fetchInit.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const controller = timeoutMs ? new AbortController() : null;
  const timer =
    controller && timeoutMs
      ? setTimeout(() => controller.abort(), timeoutMs)
      : null;

  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      ...fetchInit,
      headers,
      signal: fetchInit.signal ?? controller?.signal
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new ApiError(
        `Request timed out after ${Math.round((timeoutMs ?? 60000) / 1000)}s. Please try again.`,
        504,
        'REQUEST_TIMEOUT'
      );
    }
    throw err;
  } finally {
    if (timer) clearTimeout(timer);
  }

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    let code = 'API_ERROR';
    try {
      const errBody = (await res.json()) as {
        error?: { message?: string; code?: string; details?: Record<string, string[]> };
      };
      if (errBody.error?.message) message = errBody.error.message;
      if (errBody.error?.code) code = errBody.error.code;
      if (errBody.error?.details) {
        const firstDetail = Object.values(errBody.error.details).flat()[0];
        if (firstDetail) message = `${message}: ${firstDetail}`;
      }
    } catch {
      // Ignore non-JSON error responses
    }
    throw new ApiError(message, res.status, code);
  }

  return (await res.json()) as T;
}

export const apiClient = {
  getReadiness: () => request<ReadinessResponse>('/health/ready'),

  register: (payload: { name: string; email: string; password: string; organization?: string }) =>
    request<AuthResponse>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),

  login: (payload: { email: string; password: string }) =>
    request<AuthResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),

  me: () => request<{ user: User }>('/auth/me'),

  getDashboardSummary: () => request<DashboardSummary>('/dashboard/summary'),

  listDocuments: (params?: {
    documentType?: string;
    status?: string;
    search?: string;
    page?: number;
    limit?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params?.documentType) qs.set('documentType', params.documentType);
    if (params?.status) qs.set('status', params.status);
    if (params?.search) qs.set('search', params.search);
    if (params?.page) qs.set('page', String(params.page));
    if (params?.limit) qs.set('limit', String(params.limit));
    const query = qs.toString();
    return request<{
      items: LegalDocumentSummary[];
      pagination: { page: number; limit: number; total: number; totalPages: number };
    }>(`/documents${query ? `?${query}` : ''}`);
  },

  uploadDocument: (input: {
    file: File;
    title?: string;
    documentType?: LegalDocumentType;
    jurisdiction?: string;
    court?: string;
    decisionDate?: string;
  }) => {
    const form = new FormData();
    form.append('file', input.file);
    if (input.title) form.append('title', input.title);
    if (input.documentType) form.append('documentType', input.documentType);
    if (input.jurisdiction) form.append('jurisdiction', input.jurisdiction);
    if (input.court) form.append('court', input.court);
    if (input.decisionDate) form.append('decisionDate', input.decisionDate);

    return request<{ document: LegalDocumentSummary }>('/documents/upload', {
      method: 'POST',
      body: form
    });
  },

  getDocument: (id: string) => request<{ document: LegalDocumentDetail }>(`/documents/${id}`),

  getDocumentChunks: (id: string, page = 1, limit = 30) =>
    request<{
      chunks: DocumentChunkItem[];
      pagination: { page: number; limit: number; total: number; totalPages: number };
    }>(`/documents/${id}/chunks?page=${page}&limit=${limit}`),

  fetchDocumentPdfBlobUrl: async (id: string): Promise<string> => {
    const token = getStoredToken();
    const res = await fetch(`${API_BASE}/documents/${id}/file`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {}
    });
    if (!res.ok) {
      throw new ApiError('Unable to load original PDF file', res.status);
    }
    const blob = await res.blob();
    return URL.createObjectURL(blob);
  },

  deleteDocument: (id: string) =>
    request<{ message: string }>(`/documents/${id}`, { method: 'DELETE' }),

  analyzeDocument: (id: string) =>
    request<{
      documentId: string;
      intelligence: DocumentIntelligence;
      model: string;
      latencyMs?: number;
      disclaimer: string;
    }>(`/documents/${id}/analyze`, { method: 'POST', timeoutMs: 60000 }),

  reindexDocument: (id: string) =>
    request<{ documentId: string; indexStatus: { lexical: string; vector: string } }>(
      `/documents/${id}/reindex`,
      { method: 'POST', timeoutMs: 60000 }
    ),

  compareDocuments: (documentIds: string[], mode: 'extractive' | 'ai' = 'extractive') =>
    request<DocumentComparisonResponse>('/documents/compare', {
      method: 'POST',
      body: JSON.stringify({ documentIds, mode }),
      timeoutMs: mode === 'ai' ? 60000 : 15000
    }),

  search: (payload: {
    query: string;
    mode?: SearchMode;
    documentType?: string;
    jurisdiction?: string;
    documentIds?: string[];
    limit?: number;
  }) =>
    request<HybridSearchResponse>('/search', {
      method: 'POST',
      body: JSON.stringify(payload),
      timeoutMs: 30000
    }),

  askResearch: (payload: {
    question: string;
    conversationId?: string;
    documentIds?: string[];
    documentType?: string;
    jurisdiction?: string;
    topK?: number;
  }) =>
    request<AskResponse>('/chat/ask', {
      method: 'POST',
      body: JSON.stringify(payload),
      timeoutMs: 60000
    }),

  listConversations: () =>
    request<{ conversations: ConversationListItem[] }>('/chat/conversations'),

  getConversation: (id: string) =>
    request<{ conversation: ConversationDetail }>(`/chat/conversations/${id}`),

  deleteConversation: (id: string) =>
    request<{ message: string }>(`/chat/conversations/${id}`, { method: 'DELETE' })
};

export function resolveDocumentId(doc: { _id?: string; id?: string }): string {
  return doc.id ?? doc._id ?? '';
}
