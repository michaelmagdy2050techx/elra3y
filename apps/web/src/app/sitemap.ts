import type { MetadataRoute } from 'next';
import { siteUrl } from '@/lib/format';
import { publicGet } from '@/lib/server-api';

export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = siteUrl();
  const data = await publicGet<{
    tests: { slug: string; updatedAt: string }[];
    packages: { slug: string; updatedAt: string }[];
  }>('/sitemap', { tests: [], packages: [] }, 3600);
  return [
    { url: base, changeFrequency: 'weekly', priority: 1 },
    { url: `${base}/tests`, changeFrequency: 'weekly', priority: 0.8 },
    { url: `${base}/book`, changeFrequency: 'monthly', priority: 0.8 },
    ...data.packages.map((p) => ({
      url: `${base}/packages/${encodeURIComponent(p.slug)}`,
      lastModified: p.updatedAt,
      changeFrequency: 'monthly' as const,
      priority: 0.7,
    })),
    ...data.tests.map((x) => ({
      url: `${base}/tests/${encodeURIComponent(x.slug)}`,
      lastModified: x.updatedAt,
      changeFrequency: 'monthly' as const,
      priority: 0.6,
    })),
    { url: `${base}/privacy`, changeFrequency: 'yearly', priority: 0.2 },
    { url: `${base}/terms`, changeFrequency: 'yearly', priority: 0.2 },
  ];
}
