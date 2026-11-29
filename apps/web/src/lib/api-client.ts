'use client';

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

interface Options {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  signal?: AbortSignal;
}

async function send(path: string, opts: Options): Promise<Response> {
  const method = opts.method ?? 'GET';
  const headers: Record<string, string> = {};
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  if (method !== 'GET') headers['x-csrf-token'] = await csrfToken();
  return fetch(`/api${path}`, {
    method,
    headers,
    credentials: 'include',
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    signal: opts.signal,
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
function refreshSession(): Promise<boolean> {
  refreshing ??= send('/auth/patient/refresh', { method: 'POST' })
    .then((r) => r.ok)
    .catch(() => false)
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

/**
 * طلب للـ API: بيبعت CSRF token مع أي طلب بيغير حاجة، ولو الجلسة خلصت
 * بيجددها مرة واحدة ويعيد الطلب.
 */
export async function api<T>(path: string, opts: Options = {}): Promise<T> {
  let res = await send(path, opts);
  if (res.status === 403) {
    const err = await toError(res.clone());
    if (err.code === 'CSRF_INVALID') {
      csrfPromise = null;
      res = await send(path, opts);
    }
  }
  if (res.status === 401 && !path.startsWith('/auth/') && (await refreshSession())) {
    res = await send(path, opts);
  }
  if (!res.ok) throw await toError(res);
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export function errorMessage(err: unknown): string {
  return err instanceof ApiError ? err.message : 'حصلت مشكلة في الاتصال. جرب تاني.';
}
