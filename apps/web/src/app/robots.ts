import type { MetadataRoute } from 'next';
import { siteUrl } from '@/lib/format';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: ['/account', '/r/', '/api/', '/login', '/book/done'],
    },
    sitemap: `${siteUrl()}/sitemap.xml`,
  };
}
