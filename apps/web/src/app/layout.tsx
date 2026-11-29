import type { Metadata, Viewport } from 'next';
import { NextIntlClientProvider } from 'next-intl';
import { getLocale, getTranslations } from 'next-intl/server';
import { Readex_Pro } from 'next/font/google';
import type { ReactNode } from 'react';
import { SiteFooter } from '@/components/site/site-footer';
import { SiteHeader } from '@/components/site/site-header';
import { WhatsAppButton } from '@/components/site/whatsapp-button';
import { siteUrl } from '@/lib/format';
import { publicGet } from '@/lib/server-api';
import type { PublicBranch, PublicSettings } from '@/lib/types';
import './globals.css';

const readex = Readex_Pro({
  subsets: ['arabic', 'latin'],
  weight: ['400', '500', '700'],
  display: 'swap',
  variable: '--font-readex',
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
    <html lang={locale} dir="rtl" className={readex.variable}>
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
