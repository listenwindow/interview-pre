const API_BASE =
  (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') ??
  `http://${window.location.hostname}:8000`;
const AUTH_STORAGE_KEY = 'interview_prep_admin_auth';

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

type ApiError = Error & { status?: number; detail?: string; code?: number };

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

export type AdminUser = {
  id: number;
  username: string;
  role: 'admin' | 'user';
  is_active: boolean;
  created_at?: string;
};
export type AdminStats = {
  categories: number;
  questions: number;
  users: number;
  pending_reviews: number;
};
export type LoginResult = AdminUser & {
  access_token: string;
  token_type: string;
  expires_at: string;
};
export type CreatedUser = AdminUser & { initial_password: string };
export type Category = { id: number; name: string; sort_order: number };
export type Question = {
  id: number;
  category_id: number;
  title: string;
  answer_md: string;
  sort_order: number;
  version: number;
};
export type Draft = {
  category_name: string;
  title: string;
  answer_md: string;
  is_deleted?: boolean;
  possible_duplicate_of?: number | null;
  duplicate_title?: string | null;
  duplicate_score?: number | null;
};
export type ReviewRequest = {
  id: number;
  user_id: number;
  username: string;
  type: 'new_question' | 'edit_question';
  target_question_id: number | null;
  suggested_category_id: number | null;
  proposed_title: string;
  proposed_answer_md: string;
  reason: string;
  status: 'pending' | 'approved' | 'rejected';
  reviewer_id: number | null;
  admin_note: string | null;
  created_at: string;
  reviewed_at: string | null;
};
export type PublicQuestionDetail = {
  id: number;
  title: string;
  sort_order: number;
  answer_md: string;
  category_id: number;
  category_name: string;
};

export const api = {
  login: async (username: string, password: string): Promise<AdminUser> => {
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
  me: () => request<AdminUser>('/api/auth/me'),
  stats: () => request<AdminStats>('/api/admin/stats'),
  users: () => request<AdminUser[]>('/api/admin/users'),
  createUser: (username: string) =>
    request<CreatedUser>('/api/admin/users', {
      method: 'POST',
      body: JSON.stringify({ username }),
    }),
  resetPassword: (id: number) =>
    request<{ user_id: number; username: string; initial_password: string }>(
      `/api/admin/users/${id}/reset-password`,
      { method: 'POST' },
    ),
  setPassword: (id: number, newPassword: string) =>
    request<void>(`/api/admin/users/${id}/password`, {
      method: 'PATCH',
      body: JSON.stringify({ new_password: newPassword }),
    }),
  updateUser: (id: number, is_active: boolean) =>
    request<AdminUser>(`/api/admin/users/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ is_active }),
    }),
  deleteUser: (id: number) => request<void>(`/api/admin/users/${id}`, { method: 'DELETE' }),
  categories: () => request<Category[]>('/api/admin/categories'),
  createCategory: (name: string) =>
    request<Category>('/api/admin/categories', { method: 'POST', body: JSON.stringify({ name }) }),
  updateCategory: (id: number, name: string) =>
    request<Category>(`/api/admin/categories/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ name }),
    }),
  deleteCategory: (id: number) =>
    request<void>(`/api/admin/categories/${id}`, { method: 'DELETE' }),
  reorderCategories: (ids: number[]) =>
    request<Category[]>('/api/admin/categories/reorder', {
      method: 'PUT',
      body: JSON.stringify({ ids }),
    }),
  questions: (categoryId?: number) =>
    request<Question[]>(
      `/api/admin/questions${categoryId == null ? '' : `?category_id=${categoryId}`}`,
    ),
  createQuestion: (body: Pick<Question, 'category_id' | 'title' | 'answer_md'>) =>
    request<Question>('/api/admin/questions', { method: 'POST', body: JSON.stringify(body) }),
  updateQuestion: (id: number, body: Pick<Question, 'category_id' | 'title' | 'answer_md'>) =>
    request<Question>(`/api/admin/questions/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  deleteQuestion: (id: number) => request<void>(`/api/admin/questions/${id}`, { method: 'DELETE' }),
  reorderQuestions: (categoryId: number, ids: number[]) =>
    request<Question[]>(`/api/admin/questions/reorder?category_id=${categoryId}`, {
      method: 'PUT',
      body: JSON.stringify({ ids }),
    }),
  parseImport: (text: string) =>
    request<{ items: Draft[] }>('/api/admin/imports/parse', {
      method: 'POST',
      body: JSON.stringify({ text }),
    }),
  previewImport: (items: Draft[]) =>
    request<{ items: Draft[] }>('/api/admin/imports/preview', {
      method: 'POST',
      body: JSON.stringify({ items }),
    }),
  commitImport: (items: Draft[]) =>
    request<{ imported_count: number }>('/api/admin/imports/commit', {
      method: 'POST',
      body: JSON.stringify({ items }),
    }),
  reviews: (status: string) =>
    request<ReviewRequest[]>(`/api/admin/review-requests?status=${status}`),
  approveReview: (id: number) =>
    request<ReviewRequest>(`/api/admin/review-requests/${id}/approve`, { method: 'POST' }),
  rejectReview: (id: number, adminNote: string) =>
    request<ReviewRequest>(`/api/admin/review-requests/${id}/reject`, {
      method: 'POST',
      body: JSON.stringify({ admin_note: adminNote }),
    }),
  publicQuestion: (id: number) => request<PublicQuestionDetail>(`/api/public/questions/${id}`),
};

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : '发生未知错误，请重试。';
}
