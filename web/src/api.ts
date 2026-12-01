const API_BASE =
  (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') ??
  `http://${window.location.hostname}:8000`;
const AUTH_STORAGE_KEY = 'interview_prep_web_auth';

type StoredAuth = { token: string; expiresAt: string };

export function saveAuthToken(token: string, expiresAt: string) {
  try {
    localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify({ token, expiresAt }));
  } catch {
    /* 无痕模式或存储受限时降级为仅 Cookie */
  }
}

export function clearAuthToken() {
  try {
    localStorage.removeItem(AUTH_STORAGE_KEY);
  } catch {
    /* ignore */
  }
}

export function getAuthToken(): string | null {
  try {
    const raw = localStorage.getItem(AUTH_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredAuth>;
    if (!parsed.token || !parsed.expiresAt) {
      clearAuthToken();
      return null;
    }
    const expiresMs = Date.parse(parsed.expiresAt);
    if (!Number.isFinite(expiresMs) || Date.now() >= expiresMs) {
      clearAuthToken();
      return null;
    }
    return parsed.token;
  } catch {
    clearAuthToken();
    return null;
  }
}

export type ApiError = Error & { status?: number; detail?: string; code?: number };

let onUnauthorized: (() => void) | null = null;
export function setUnauthorizedHandler(handler: () => void) {
  onUnauthorized = handler;
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getAuthToken();
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...init,
      credentials: 'include',
      headers: {
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...init.headers,
      },
    });
  } catch {
    throw new Error(`无法连接 API（${API_BASE}）。请确认后端正在运行。`);
  }
  if (response.status === 401 && !path.startsWith('/api/auth/login')) {
    clearAuthToken();
    onUnauthorized?.();
  }
  if (response.status === 204) return undefined as T;
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const message =
      typeof body?.message === 'string' && body.message ? body.message : `请求失败（${response.status}）`;
    const fieldReasons: string[] = Array.isArray(body?.errors)
      ? body.errors
          .map((item: { field?: string; reason?: string }) => item?.reason)
          .filter((item: unknown): item is string => typeof item === 'string' && item.length > 0)
      : [];
    const error = new Error(
      fieldReasons.length ? `${message}：${fieldReasons.join('；')}` : message,
    ) as ApiError;
    error.status = response.status;
    error.detail = message;
    error.code = typeof body?.code === 'number' ? body.code : undefined;
    throw error;
  }
  // 后端统一信封 {code,message,data}，此处只把业务数据交给调用方。
  return (body?.data ?? undefined) as T;
}

export type Me = { id: number; username: string; role: 'admin' | 'user'; is_active: boolean };
export type LoginResult = Me & { access_token: string; token_type: string; expires_at: string };
export type PublicCategory = {
  id: number;
  name: string;
  sort_order: number;
  question_count: number;
};
export type PublicBrief = { id: number; title: string; sort_order: number };
export type PublicDetail = PublicBrief & {
  answer_md: string;
  category_id: number;
  category_name: string;
};
export type MyCategory = { id: number; name: string; sort_order: number; name_exists: boolean };
export type MasteryStatus = 'unfamiliar' | 'fuzzy' | 'mastered';
export type MyQuestionBrief = {
  id: number;
  category_id: number;
  title: string;
  sort_order: number;
  source_public_id: number | null;
  source_version: number | null;
  is_customized: boolean;
  public_version: number | null;
  mastery_status: MasteryStatus;
};
export type MyQuestion = MyQuestionBrief & { answer_md: string };
export type Star = {
  id: number;
  user_question_id: number;
  title: string;
  answer_md: string;
  category_id: number;
  category_name: string;
  sort_order: number;
  source_public_id: number | null;
  source_version: number | null;
  mastery_status: MasteryStatus;
};
export type Review = {
  id: number;
  type: 'new_question' | 'edit_question';
  target_question_id: number | null;
  suggested_category_id: number | null;
  proposed_title: string;
  proposed_answer_md: string;
  reason: string;
  status: 'pending' | 'approved' | 'rejected';
  admin_note: string | null;
  created_at: string;
  reviewed_at: string | null;
};
export type ImportResult = {
  imported: MyQuestion[];
  skipped_public_question_ids: number[];
  target_category_id: number;
};
export type AiMessage = {
  id: number;
  role: 'user' | 'assistant';
  content: string;
  created_at: string;
};
export type PublicSearchHit = {
  id: number;
  title: string;
  category_id: number;
  category_name: string;
  snippet: string;
};
export type MySearchHit = {
  id: number;
  title: string;
  category_id: number;
  category_name: string;
  mastery_status: MasteryStatus;
  source_public_id: number | null;
  snippet: string;
};
export type SearchResult = { public: PublicSearchHit[]; mine: MySearchHit[] };

export async function streamAiChat(
  userQuestionId: number,
  message: string,
  handlers: {
    onDelta: (delta: string) => void;
    onError: (message: string) => void;
    onDone: () => void;
    signal?: AbortSignal;
  },
): Promise<void> {
  const token = getAuthToken();
  let response: Response;
  try {
    response = await fetch(`${API_BASE}/api/ai/chat`, {
      method: 'POST',
      credentials: 'include',
      signal: handlers.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ user_question_id: userQuestionId, message }),
    });
  } catch (err) {
    if (handlers.signal?.aborted) {
      handlers.onDone();
      return;
    }
    handlers.onError(err instanceof Error ? err.message : `无法连接 API（${API_BASE}）。`);
    return;
  }

  if (response.status === 401) {
    clearAuthToken();
    onUnauthorized?.();
    handlers.onError('登录已失效，请重新登录。');
    return;
  }

  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const detail =
      typeof body?.detail === 'string' ? body.detail : `AI 请求失败（${response.status}）`;
    handlers.onError(detail);
    return;
  }

  if (!response.body) {
    handlers.onError('浏览器不支持流式响应。');
    return;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let finished = false;

  const processLine = (rawLine: string) => {
    const line = rawLine.trim();
    if (!line.startsWith('data:')) return;
    const payload = line.slice(5).trim();
    if (!payload) return;
    if (payload === '[DONE]') {
      finished = true;
      handlers.onDone();
      return;
    }
    try {
      const parsed = JSON.parse(payload) as { delta?: string; error?: string };
      if (parsed.delta) handlers.onDelta(parsed.delta);
      if (parsed.error) {
        finished = true;
        handlers.onError(parsed.error);
      }
    } catch {
      /* 忽略非 JSON 心跳行 */
    }
  };

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        processLine(line);
        if (finished) return;
      }
    }
    if (buffer.trim()) processLine(buffer);
    if (!finished) handlers.onDone();
  } catch (err) {
    if (handlers.signal?.aborted) {
      if (!finished) handlers.onDone();
      return;
    }
    handlers.onError(err instanceof Error ? err.message : '流式连接中断，请重试。');
  }
}

export const api = {
  login: async (username: string, password: string): Promise<Me> => {
    const result = await request<LoginResult>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    });
    if (result.access_token && result.expires_at)
      saveAuthToken(result.access_token, result.expires_at);
    return {
      id: result.id,
      username: result.username,
      role: result.role,
      is_active: result.is_active,
    };
  },
  logout: async () => {
    try {
      await request<void>('/api/auth/logout', { method: 'POST' });
    } finally {
      clearAuthToken();
    }
  },
  me: () => request<Me>('/api/auth/me'),
  changePassword: async (oldPassword: string, newPassword: string) => {
    await request<void>('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ old_password: oldPassword, new_password: newPassword }),
    });
    clearAuthToken();
  },

  publicCategories: () => request<PublicCategory[]>('/api/public/categories'),
  publicQuestions: (categoryId: number) =>
    request<PublicBrief[]>(`/api/public/categories/${categoryId}/questions`),
  publicQuestion: (id: number) => request<PublicDetail>(`/api/public/questions/${id}`),

  myCategories: () => request<MyCategory[]>('/api/my/categories'),
  createMyCategory: (name: string) =>
    request<MyCategory>('/api/my/categories', { method: 'POST', body: JSON.stringify({ name }) }),
  renameMyCategory: (id: number, name: string) =>
    request<MyCategory>(`/api/my/categories/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ name }),
    }),
  deleteMyCategory: (id: number) => request<void>(`/api/my/categories/${id}`, { method: 'DELETE' }),
  reorderMyCategories: (ids: number[]) =>
    request<MyCategory[]>('/api/my/categories/reorder', {
      method: 'PUT',
      body: JSON.stringify({ ids }),
    }),
  myQuestions: (categoryId?: number, masteryStatus?: string) => {
    const params = new URLSearchParams();
    if (categoryId != null) params.set('category_id', String(categoryId));
    if (masteryStatus && masteryStatus !== 'all') params.set('mastery_status', masteryStatus);
    const qs = params.toString();
    return request<MyQuestionBrief[]>(`/api/my/questions${qs ? `?${qs}` : ''}`);
  },
  myQuestion: (id: number) => request<MyQuestion>(`/api/my/questions/${id}`),
  createMyQuestion: (body: { category_id: number; title: string; answer_md: string }) =>
    request<MyQuestion>('/api/my/questions', { method: 'POST', body: JSON.stringify(body) }),
  updateMyQuestion: (id: number, body: { category_id: number; title: string; answer_md: string }) =>
    request<MyQuestion>(`/api/my/questions/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  updateMyMastery: (id: number, masteryStatus: MasteryStatus) =>
    request<MyQuestionBrief>(`/api/my/questions/${id}/mastery`, {
      method: 'PATCH',
      body: JSON.stringify({ mastery_status: masteryStatus }),
    }),
  syncMyQuestion: (id: number) =>
    request<MyQuestion>(`/api/my/questions/${id}/sync`, { method: 'POST' }),
  deleteMyQuestion: (id: number) => request<void>(`/api/my/questions/${id}`, { method: 'DELETE' }),
  reorderMyQuestions: (categoryId: number, ids: number[]) =>
    request<MyQuestionBrief[]>('/api/my/questions/reorder', {
      method: 'PUT',
      body: JSON.stringify({ category_id: categoryId, ids }),
    }),
  importQuestions: (publicQuestionIds: number[], targetCategoryId?: number | null) =>
    request<ImportResult>('/api/my/questions/import', {
      method: 'POST',
      body: JSON.stringify({
        public_question_ids: publicQuestionIds,
        target_category_id: targetCategoryId ?? null,
      }),
    }),

  starred: () => request<Star[]>('/api/starred'),
  star: (userQuestionId: number) =>
    request<Star>('/api/starred', {
      method: 'POST',
      body: JSON.stringify({ user_question_id: userQuestionId }),
    }),
  unstar: (userQuestionId: number) =>
    request<void>(`/api/starred/${userQuestionId}`, { method: 'DELETE' }),
  reorderStarred: (ids: number[]) =>
    request<Star[]>('/api/starred/reorder', { method: 'PUT', body: JSON.stringify({ ids }) }),

  createReview: (body: {
    type: 'new_question' | 'edit_question';
    target_question_id?: number | null;
    suggested_category_id?: number | null;
    proposed_title: string;
    proposed_answer_md: string;
    reason: string;
  }) => request<Review>('/api/review-requests', { method: 'POST', body: JSON.stringify(body) }),
  myReviews: () => request<Review[]>('/api/review-requests/mine'),

  aiMessages: (userQuestionId: number) =>
    request<AiMessage[]>(`/api/ai/conversations/${userQuestionId}/messages`),
  search: (q: string) => request<SearchResult>(`/api/search?q=${encodeURIComponent(q)}`),
};

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : '发生未知错误，请重试。';
}
