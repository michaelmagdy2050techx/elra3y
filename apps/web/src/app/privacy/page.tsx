import type { Metadata } from 'next';
import { LegalPage } from '@/components/legal/legal-page';
import { PRIVACY_UPDATED, privacySections } from '@/content/legal.ar';

export const metadata: Metadata = {
  title: 'سياسة الخصوصية',
  alternates: { canonical: '/privacy' },
};

export default function PrivacyPage() {
  return <LegalPage title="سياسة الخصوصية" updated={PRIVACY_UPDATED} sections={privacySections} />;
}
