import type { Metadata } from 'next';
import { LoginForm } from '@/components/auth/login-form';

export const metadata: Metadata = { title: 'ادخل ملفك الصحي', robots: { index: false } };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;
  // التحويل جوه الموقع بس (منع open redirect)
  const safeNext = next && next.startsWith('/') && !next.startsWith('//') ? next : '/account';
  return <LoginForm next={safeNext} />;
}
