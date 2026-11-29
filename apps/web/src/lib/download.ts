'use client';

/** تحميل ملف من الـ API (PDF أو بياناتي) مع تجديد الجلسة لو خلصت */
export async function downloadFile(path: string, filename: string): Promise<void> {
  let res = await fetch(`/api${path}`, { credentials: 'include' });
  if (res.status === 401) {
    const csrf = (await (await fetch('/api/auth/csrf', { credentials: 'include' })).json()) as {
      csrfToken: string;
    };
    await fetch('/api/auth/patient/refresh', {
      method: 'POST',
      credentials: 'include',
      headers: { 'x-csrf-token': csrf.csrfToken },
    });
    res = await fetch(`/api${path}`, { credentials: 'include' });
  }
  if (!res.ok) throw new Error('download failed');
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
