const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') ?? `http://${window.location.hostname}:8000`;

export type ApiError = Error & { status?: number };

let onUnauthorized: (() => void) | null = null;
export function setUnauthorizedHandler(handler: () => void) { onUnauthorized = handler; }

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...init,
      credentials: 'include',
      headers: { ...(init.body ? { 'Content-Type': 'application/json' } : {}), ...init.headers },
    });
  } catch {
    throw new Error(`无法连接 API（${API_BASE}）。请确认后端正在运行。`);
  }
  if (response.status === 401 && !path.startsWith('/api/auth/login')) onUnauthorized?.();
  if (response.status === 204) return undefined as T;
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const detail = typeof body?.detail === 'string' ? body.detail : `请求失败（${response.status}）`;
    const error = new Error(detail) as ApiError;
    error.status = response.status;
    throw error;
  }
  return body as T;
}

export type Me = { id: number; username: string; role: 'admin' | 'user'; is_active: boolean };
export type PublicCategory = { id: number; name: string; sort_order: number };
export type PublicBrief = { id: number; title: string; sort_order: number };
export type PublicDetail = PublicBrief & { answer_md: string; category_id: number; category_name: string };
export type MyCategory = { id: number; name: string; sort_order: number; name_exists: boolean };
export type MyQuestion = { id: number; category_id: number; title: string; answer_md: string; sort_order: number; source_public_id: number | null; source_version: number | null };
export type Star = { id: number; user_question_id: number; title: string; answer_md: string; category_id: number; category_name: string; sort_order: number; source_public_id: number | null; source_version: number | null };
export type Review = { id: number; type: 'new_question' | 'edit_question'; target_question_id: number | null; suggested_category_id: number | null; proposed_title: string; proposed_answer_md: string; reason: string; status: 'pending' | 'approved' | 'rejected'; admin_note: string | null; created_at: string; reviewed_at: string | null };
export type ImportResult = { imported: MyQuestion[]; skipped_public_question_ids: number[]; target_category_id: number };

export const api = {
  login: (username: string, password: string) => request<Me>('/api/auth/login', { method: 'POST', body: JSON.stringify({ username, password }) }),
  logout: () => request<void>('/api/auth/logout', { method: 'POST' }),
  me: () => request<Me>('/api/auth/me'),

  publicCategories: () => request<PublicCategory[]>('/api/public/categories'),
  publicQuestions: (categoryId: number) => request<PublicBrief[]>(`/api/public/categories/${categoryId}/questions`),
  publicQuestion: (id: number) => request<PublicDetail>(`/api/public/questions/${id}`),

  myCategories: () => request<MyCategory[]>('/api/my/categories'),
  createMyCategory: (name: string) => request<MyCategory>('/api/my/categories', { method: 'POST', body: JSON.stringify({ name }) }),
  renameMyCategory: (id: number, name: string) => request<MyCategory>(`/api/my/categories/${id}`, { method: 'PATCH', body: JSON.stringify({ name }) }),
  deleteMyCategory: (id: number) => request<void>(`/api/my/categories/${id}`, { method: 'DELETE' }),
  myQuestions: (categoryId?: number) => request<MyQuestion[]>(`/api/my/questions${categoryId == null ? '' : `?category_id=${categoryId}`}`),
  createMyQuestion: (body: { category_id: number; title: string; answer_md: string }) => request<MyQuestion>('/api/my/questions', { method: 'POST', body: JSON.stringify(body) }),
  updateMyQuestion: (id: number, body: { category_id: number; title: string; answer_md: string }) => request<MyQuestion>(`/api/my/questions/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  deleteMyQuestion: (id: number) => request<void>(`/api/my/questions/${id}`, { method: 'DELETE' }),
  importQuestions: (publicQuestionIds: number[], targetCategoryId?: number | null) => request<ImportResult>('/api/my/questions/import', { method: 'POST', body: JSON.stringify({ public_question_ids: publicQuestionIds, target_category_id: targetCategoryId ?? null }) }),

  starred: () => request<Star[]>('/api/starred'),
  star: (userQuestionId: number) => request<Star>('/api/starred', { method: 'POST', body: JSON.stringify({ user_question_id: userQuestionId }) }),
  unstar: (userQuestionId: number) => request<void>(`/api/starred/${userQuestionId}`, { method: 'DELETE' }),
  reorderStarred: (ids: number[]) => request<Star[]>('/api/starred/reorder', { method: 'PUT', body: JSON.stringify({ ids }) }),

  createReview: (body: { type: 'new_question' | 'edit_question'; target_question_id?: number | null; suggested_category_id?: number | null; proposed_title: string; proposed_answer_md: string; reason: string }) => request<Review>('/api/review-requests', { method: 'POST', body: JSON.stringify(body) }),
  myReviews: () => request<Review[]>('/api/review-requests/mine'),
};

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : '发生未知错误，请重试。';
}