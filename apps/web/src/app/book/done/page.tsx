import type { Metadata } from 'next';
import { BookingDone } from '@/components/booking/booking-done';

export const metadata: Metadata = { title: 'حجزك اتأكد', robots: { index: false } };

export default async function DonePage({
  searchParams,
}: {
  searchParams: Promise<{ id?: string }>;
}) {
  const { id } = await searchParams;
  return <BookingDone id={id ?? ''} />;
}
