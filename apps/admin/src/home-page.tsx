import { LogoMark } from '@alraei/ui';
import { useTranslation } from 'react-i18next';

export function HomePage() {
  const { t } = useTranslation();
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-surface p-4">
      <LogoMark className="h-14 w-14" />
      <h1 className="text-xl font-bold">{t('appName')}</h1>
      <p className="text-muted">{t('comingSoon')}</p>
    </main>
  );
}
