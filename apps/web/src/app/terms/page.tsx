import type { Metadata } from 'next';
import { LegalPage } from '@/components/legal/legal-page';
import { PRIVACY_UPDATED, termsSections } from '@/content/legal.ar';

export const metadata: Metadata = { title: 'شروط الاستخدام', alternates: { canonical: '/terms' } };

export default function TermsPage() {
  return <LegalPage title="شروط الاستخدام" updated={PRIVACY_UPDATED} sections={termsSections} />;
}
