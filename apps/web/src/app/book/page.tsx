import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { BookingFlow } from '@/components/booking/booking-flow';
import type { CatalogPackage, CatalogTest } from '@/components/booking/types';
import { publicGet } from '@/lib/server-api';
import type { HomeZone, PublicBranch, PublicSettings } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('booking');
  return {
    title: t('title'),
    description: t('metaDescription'),
    alternates: { canonical: '/book' },
  };
}

type Props = { searchParams: Promise<{ test?: string; package?: string; location?: string }> };

export default async function BookPage({ searchParams }: Props) {
  const sp = await searchParams;
  const [catalog, packages, branches, zones, settings] = await Promise.all([
    publicGet<{ tests: CatalogTest[] }>('/tests?limit=50', { tests: [] }, 120),
    publicGet<CatalogPackage[]>('/packages', [], 120),
    publicGet<PublicBranch[]>('/branches', [], 120),
    publicGet<HomeZone[]>('/home-zones', [], 120),
    publicGet<PublicSettings>('/settings', {}, 120),
  ]);
  return (
    <BookingFlow
      tests={catalog.tests}
      packages={packages}
      branches={branches}
      zones={zones}
      cancellationHours={settings['booking.cancellationWindowHours'] ?? 6}
      initial={{
        testId: sp.test,
        packageId: sp.package,
        location: sp.location === 'home' ? 'HOME' : undefined,
      }}
    />
  );
}
