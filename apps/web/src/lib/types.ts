/** أشكال البيانات اللي بترجع من الـ API العام */
export interface PublicTest {
  id: string;
  slug: string;
  code: string;
  nameAr: string;
  nameEn: string;
  description: string | null;
  preparation: string | null;
  fastingHours: number;
  turnaroundHours: number;
  price: number;
  updatedAt: string;
  category: { slug: string; name: string } | null;
}

export interface PublicPackage {
  id: string;
  slug: string;
  name: string;
  tagline: string | null;
  description?: string | null;
  price: number;
  testsTotal: number;
  savings: number;
  fastingHours: number;
  turnaroundHours: number;
  updatedAt: string;
  tests: {
    id: string;
    slug: string;
    nameAr: string;
    fastingHours: number;
    preparation: string | null;
  }[];
}

export interface PublicBranch {
  id: string;
  name: string;
  slug: string;
  address: string;
  phones: string[];
  mapUrl: string | null;
  hours: { weekday: number; opensAt: string; closesAt: string }[];
}

export interface HomeZone {
  id: string;
  name: string;
  visitFee: number;
  branchId: string;
}

export interface PublicSettings {
  'contact.phones'?: string[];
  'contact.whatsapp'?: string;
  'contact.email'?: string;
  'contact.workingHoursText'?: string;
  'booking.cancellationWindowHours'?: number;
  'booking.maxDaysAhead'?: number;
}

export interface Testimonial {
  id: string;
  displayName: string;
  rating: number;
  body: string;
}
