/** خطأ من الـ API بكود ثابت ورسالة عربية جاهزة للعرض */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
  }
}

let csrfPromise: Promise<string> | null = null;
function csrfToken(): Promise<string> {
  csrfPromise ??= fetch('/api/auth/csrf', { credentials: 'include' })
    .then((r) => r.json() as Promise<{ csrfToken: string }>)
    .then((d) => d.csrfToken)
    .catch((err: unknown) => {
      csrfPromise = null;
      throw err;
    });
  return csrfPromise;
}

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

async function send(path: string, method: Method, body?: unknown): Promise<Response> {
  const headers: Record<string, string> = {};
  const isForm = body instanceof FormData;
  if (body !== undefined && !isForm) headers['Content-Type'] = 'application/json';
  if (method !== 'GET') headers['x-csrf-token'] = await csrfToken();
  return fetch(`/api${path}`, {
    method,
    headers,
    credentials: 'include',
    body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
  });
}

async function toError(res: Response): Promise<ApiError> {
  const data = (await res.json().catch(() => null)) as {
    error?: { code: string; message: string; details?: unknown };
  } | null;
  return new ApiError(
    res.status,
    data?.error?.code ?? 'NETWORK',
    data?.error?.message ?? 'حصلت مشكلة في الاتصال. جرب تاني.',
    data?.error?.details,
  );
}

let refreshing: Promise<boolean> | null = null;
function refresh(): Promise<boolean> {
  refreshing ??= send('/auth/staff/refresh', 'POST')
    .then((r) => r.ok)
    .catch(() => false)
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

/** طلب للـ API مع CSRF وتجديد الجلسة مرة واحدة لو خلصت */
export async function api<T>(path: string, method: Method = 'GET', body?: unknown): Promise<T> {
  let res = await send(path, method, body);
  if (res.status === 403 && (await toError(res.clone())).code === 'CSRF_INVALID') {
    csrfPromise = null;
    res = await send(path, method, body);
  }
  if (res.status === 401 && !path.startsWith('/auth/') && (await refresh())) {
    res = await send(path, method, body);
  }
  if (!res.ok) throw await toError(res);
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export const errorMessage = (err: unknown): string =>
  err instanceof ApiError ? err.message : 'حصلت مشكلة في الاتصال. جرب تاني.';

/** تحميل ملف (PDF) بالجلسة الحالية */
export async function download(path: string, filename: string): Promise<void> {
  let res = await fetch(`/api${path}`, { credentials: 'include' });
  if (res.status === 401 && (await refresh()))
    res = await fetch(`/api${path}`, { credentials: 'include' });
  if (!res.ok) throw await toError(res);
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
