import type { Metadata } from 'next';
import { ResultLink } from '@/components/account/result-link';

export const metadata: Metadata = {
  title: 'افتح نتيجتك',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

export default async function ResultLinkPage({ params }: { params: Promise<{ token: string }> }) {
  return <ResultLink token={(await params).token} />;
}
