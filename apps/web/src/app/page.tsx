import { Button, LogoMark } from '@alraei/ui';
import { getTranslations } from 'next-intl/server';

// صفحة مؤقتة للتأكد إن الهيكل شغال. الصفحة الرئيسية الكاملة في الخطوة 11.
export default async function HomePage() {
  const t = await getTranslations();
  return (
    <main className="mx-auto flex min-h-dvh max-w-3xl flex-col items-center justify-center gap-6 bg-surface px-4 text-center">
      <LogoMark className="h-16 w-16" />
      <p className="text-muted">
        {t('meta.siteName')}: {t('meta.tagline')}
      </p>
      <h1 className="text-2xl font-bold leading-relaxed sm:text-4xl">{t('home.heroTitle')}</h1>
      <div className="flex flex-wrap justify-center gap-3">
        <Button variant="booking" size="lg">
          {t('home.bookNow')}
        </Button>
        <Button variant="outline" size="lg">
          {t('home.seePackages')}
        </Button>
      </div>
    </main>
  );
}
