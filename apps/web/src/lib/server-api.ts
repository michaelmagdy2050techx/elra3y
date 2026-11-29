import 'server-only';

const API = process.env.API_INTERNAL_URL ?? 'http://localhost:4000';

/**
 * بيانات عامة للصفحات اللي بتتعمل على السيرفر (SEO).
 * لو الـ API مش متاح، الصفحة بتظهر بالبيانات الاحتياطية بدل ما تقع.
 */
export async function publicGet<T>(path: string, fallback: T, revalidate = 300): Promise<T> {
  try {
    const res = await fetch(`${API}/api/public${path}`, { next: { revalidate } });
    if (!res.ok) return fallback;
    return (await res.json()) as T;
  } catch {
    return fallback;
  }
}

/** زي publicGet بس بيرجع null لو مش موجود (عشان notFound) */
export async function publicGetOrNull<T>(path: string, revalidate = 300): Promise<T | null> {
  try {
    const res = await fetch(`${API}/api/public${path}`, { next: { revalidate } });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`API ${res.status}`);
    return (await res.json()) as T;
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('API')) throw err;
    return null;
  }
}
