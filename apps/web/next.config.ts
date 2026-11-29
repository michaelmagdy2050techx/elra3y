import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

const apiUrl = process.env.API_INTERNAL_URL ?? 'http://localhost:4000';

const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
];

const nextConfig: NextConfig = {
  output: 'standalone',
  transpilePackages: ['@alraei/ui'],
  poweredByHeader: false,
  // الـ E2E بيبني نسخة منفصلة عشان ميتلخبطش مع سيرفر التطوير
  distDir: process.env.NEXT_DIST_DIR ?? '.next',
  // الـ API على نفس الدومين (/api) عشان الكوكيز تبقى same-origin.
  // في الإنتاج Caddy بيوجّه /api للـ API مباشرة، والـ rewrite ده للتطوير.
  async rewrites() {
    return [{ source: '/api/:path*', destination: `${apiUrl}/api/:path*` }];
  },
  async headers() {
    return [
      { source: '/:path*', headers: securityHeaders },
      // صفحات النتايج والحساب متتخزنش في أي cache
      { source: '/(account|r)/:path*', headers: [{ key: 'Cache-Control', value: 'no-store' }] },
    ];
  },
};

export default withNextIntl(nextConfig);
