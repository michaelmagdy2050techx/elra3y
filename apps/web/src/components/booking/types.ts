export interface CatalogTest {
  id: string;
  slug: string;
  nameAr: string;
  nameEn: string;
  code: string;
  price: number;
  fastingHours: number;
  category: { slug: string; name: string } | null;
}

export interface CatalogPackage {
  id: string;
  slug: string;
  name: string;
  tagline: string | null;
  price: number;
  tests: { id: string }[];
}

export interface SelectedItem {
  type: 'test' | 'package';
  id: string;
  name: string;
  price: number;
}

export interface Quote {
  lines: { type: 'test' | 'package'; id: string; name: string; price: number }[];
  removedDuplicates: string[];
  subtotal: number;
  visitFee: number;
  discount: number;
  total: number;
  coupon: { code: string; status: string; message: string } | null;
  preparation: { fastingHours: number; instructions: string[] };
  turnaroundHours: number;
}

export interface DayAvailability {
  date: string;
  weekday: number;
  closed: boolean;
  slots: { startsAt: string; time: string; remaining: number }[];
}

export interface Me {
  id: string;
  phone: string;
  profiles: {
    id: string;
    fullName: string;
    relation: string;
    birthDate: string | null;
    sex: string | null;
  }[];
}
