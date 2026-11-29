import { getTranslations } from 'next-intl/server';
import Link from 'next/link';

export default async function NotFound() {
  const t = await getTranslations('common');
  return (
    <div className="mx-auto max-w-xl px-4 py-20 text-center">
      <h1 className="text-2xl font-bold text-navy">{t('notFoundTitle')}</h1>
      <p className="mt-3 leading-relaxed text-muted">{t('notFoundText')}</p>
      <Link
        href="/"
        className="mt-8 inline-flex min-h-touch items-center rounded-xl bg-navy px-6 font-medium text-white"
      >
        {t('home')}
      </Link>
    </div>
  );
}
