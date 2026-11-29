import type { Metadata } from 'next';
import { ResultView } from '@/components/account/result-view';

export const metadata: Metadata = { title: 'نتيجة التحليل', robots: { index: false } };

export default async function ResultPage({ params }: { params: Promise<{ id: string }> }) {
  return <ResultView id={(await params).id} />;
}
