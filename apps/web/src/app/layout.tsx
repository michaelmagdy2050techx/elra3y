import type { Metadata, Viewport } from 'next';
import { NextIntlClientProvider } from 'next-intl';
import { getLocale, getTranslations } from 'next-intl/server';
import localFont from 'next/font/local';
import type { ReactNode } from 'react';
import { SiteFooter } from '@/components/site/site-footer';
import { SiteHeader } from '@/components/site/site-header';
import { WhatsAppButton } from '@/components/site/whatsapp-button';
import { siteUrl } from '@/lib/format';
import { publicGet } from '@/lib/server-api';
import type { PublicBranch, PublicSettings } from '@/lib/types';
import './globals.css';

// خط Readex Pro (رخصة OFL) متحمّل مع المشروع، فالبناء مش محتاج يوصل لـ Google Fonts.
// العربي واللاتيني ملفات منفصلة، والمتصفح بياخد كل حرف من الملف اللي فيه.
const readexArabic = localFont({
  src: [
    { path: '../fonts/readex-pro-arabic-400-normal.woff2', weight: '400' },
    { path: '../fonts/readex-pro-arabic-500-normal.woff2', weight: '500' },
    { path: '../fonts/readex-pro-arabic-700-normal.woff2', weight: '700' },
  ],
  display: 'swap',
  variable: '--font-readex-ar',
});
const readexLatin = localFont({
  src: [
    { path: '../fonts/readex-pro-latin-400-normal.woff2', weight: '400' },
    { path: '../fonts/readex-pro-latin-500-normal.woff2', weight: '500' },
    { path: '../fonts/readex-pro-latin-700-normal.woff2', weight: '700' },
  ],
  display: 'swap',
  variable: '--font-readex-latin',
});

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('meta');
  return {
    metadataBase: new URL(siteUrl()),
    title: { default: `${t('siteName')} | ${t('tagline')}`, template: `%s | ${t('siteName')}` },
    description: t('description'),
    openGraph: { type: 'website', locale: 'ar_EG', siteName: t('siteName') },
    alternates: { canonical: '/' },
  };
}

export const viewport: Viewport = { themeColor: '#0B2A5B', width: 'device-width', initialScale: 1 };

export default async function RootLayout({ children }: { children: ReactNode }) {
  const locale = await getLocale();
  const t = await getTranslations('whatsapp');
  const [settings, branches] = await Promise.all([
    publicGet<PublicSettings>('/settings', {}),
    publicGet<PublicBranch[]>('/branches', []),
  ]);
  const whatsapp = settings['contact.whatsapp'] ?? process.env.NEXT_PUBLIC_WHATSAPP_NUMBER ?? '';
  return (
    <html lang={locale} dir="rtl" className={`${readexArabic.variable} ${readexLatin.variable}`}>
      <body className="min-h-dvh bg-white font-sans text-navy antialiased">
        <NextIntlClientProvider>
          <SiteHeader />
          <main id="main">{children}</main>
          <SiteFooter branches={branches} settings={settings} />
          {whatsapp ? <WhatsAppButton number={whatsapp} label={t('label')} /> : null}
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
