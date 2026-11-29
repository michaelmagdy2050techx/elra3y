import { Logo } from '@alraei/ui';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';

export async function SiteHeader() {
  const t = await getTranslations('nav');
  const links = [
    { href: '/#packages', label: t('packages') },
    { href: '/#how', label: t('howItWorks') },
    { href: '/#home-visit', label: t('homeVisit') },
    { href: '/#branches', label: t('branches') },
  ];
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/85">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:start-4 focus:top-2 focus:rounded-lg focus:bg-navy focus:px-4 focus:py-2 focus:text-white"
      >
        {t('skip')}
      </a>
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-2 px-4 sm:gap-4">
        <Link
          href="/"
          className="shrink-0 rounded-lg focus-visible:outline-2 focus-visible:outline-brand"
        >
          <Logo />
        </Link>
        <nav aria-label="الأقسام" className="ms-6 hidden items-center gap-1 lg:flex">
          {links.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className="rounded-lg px-3 py-2 text-sm text-muted hover:text-navy"
            >
              {l.label}
            </Link>
          ))}
        </nav>
        <div className="ms-auto flex items-center gap-1.5 sm:gap-2">
          <Link
            href="/account"
            className="hidden min-h-touch items-center rounded-xl border border-line px-4 text-sm font-medium text-navy hover:bg-surface sm:inline-flex"
          >
            {t('myFile')}
          </Link>
          <Link
            href="/book"
            className="inline-flex min-h-touch items-center whitespace-nowrap rounded-xl bg-brand px-3 text-sm sm:px-4 font-medium text-white hover:bg-brand/90"
          >
            {t('book')}
          </Link>
          <details className="group relative lg:hidden">
            <summary className="flex size-11 cursor-pointer list-none items-center justify-center rounded-xl border border-line text-navy [&::-webkit-details-marker]:hidden">
              <span className="sr-only">{t('menu')}</span>
              <svg viewBox="0 0 24 24" className="size-5" aria-hidden="true">
                <path
                  d="M4 7h16M4 12h16M4 17h16"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
              </svg>
            </summary>
            <nav
              aria-label="القايمة"
              className="absolute end-0 top-13 w-56 rounded-card border border-line bg-white p-2"
            >
              {[
                ...links,
                { href: '/tests', label: t('tests') },
                { href: '/account', label: t('myFile') },
              ].map((l) => (
                <Link
                  key={l.href}
                  href={l.href}
                  className="flex min-h-touch items-center rounded-lg px-3 text-navy hover:bg-surface"
                >
                  {l.label}
                </Link>
              ))}
            </nav>
          </details>
        </div>
      </div>
    </header>
  );
}
