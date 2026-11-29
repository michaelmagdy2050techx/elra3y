import { Logo } from '@alraei/ui';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { timeLabel, WEEKDAYS_AR } from '@/lib/format';
import type { PublicBranch, PublicSettings } from '@/lib/types';

/** بيجمع الأيام اللي ليها نفس المواعيد: "السبت - الخميس: 8 ص - 10 م" */
function hoursSummary(hours: PublicBranch['hours']): string[] {
  const lines: string[] = [];
  const order = [6, 0, 1, 2, 3, 4, 5]; // الأسبوع المصري بيبدأ السبت
  let i = 0;
  while (i < order.length) {
    const day = order[i]!;
    const h = hours.find((x) => x.weekday === day);
    let j = i;
    while (j + 1 < order.length) {
      const next = hours.find((x) => x.weekday === order[j + 1]);
      if (
        (!h && !next) ||
        (h && next && h.opensAt === next.opensAt && h.closesAt === next.closesAt)
      )
        j++;
      else break;
    }
    const range = i === j ? WEEKDAYS_AR[day]! : `${WEEKDAYS_AR[day]} - ${WEEKDAYS_AR[order[j]!]}`;
    lines.push(`${range}: ${h ? `${timeLabel(h.opensAt)} - ${timeLabel(h.closesAt)}` : 'إجازة'}`);
    i = j + 1;
  }
  return lines;
}

export async function SiteFooter({
  branches,
  settings,
}: {
  branches: PublicBranch[];
  settings: PublicSettings;
}) {
  const t = await getTranslations('footer');
  const phones = settings['contact.phones'] ?? [];
  return (
    <footer id="branches" className="mt-20 scroll-mt-20 border-t border-line bg-surface">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-12 md:grid-cols-[1.2fr_2fr_1fr]">
        <div className="space-y-3">
          <Logo />
          {settings['contact.workingHoursText'] ? (
            <p className="text-sm leading-relaxed text-muted">
              {settings['contact.workingHoursText']}
            </p>
          ) : null}
        </div>
        <div className="space-y-4">
          <h2 className="text-lg font-bold text-navy">{t('branches')}</h2>
          <ul className="grid gap-5 sm:grid-cols-2">
            {branches.map((b) => (
              <li key={b.id} className="space-y-1.5 text-sm">
                <p className="font-medium text-navy">{b.name}</p>
                <p className="text-muted">{b.address}</p>
                {b.phones.map((p) => (
                  <a
                    key={p}
                    href={`tel:${p}`}
                    dir="ltr"
                    className="block text-end text-brand sm:text-start"
                  >
                    {p}
                  </a>
                ))}
                <ul className="text-muted">
                  {hoursSummary(b.hours).map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
                {b.mapUrl ? (
                  <a
                    href={b.mapUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-block py-1 text-brand underline-offset-4 hover:underline"
                  >
                    {t('map')}
                  </a>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
        <div className="space-y-3 text-sm">
          <h2 className="text-lg font-bold text-navy">{t('contact')}</h2>
          {phones.map((p) => (
            <a key={p} href={`tel:${p}`} className="block py-1 text-navy" dir="ltr">
              {p}
            </a>
          ))}
          {settings['contact.email'] ? (
            <a href={`mailto:${settings['contact.email']}`} className="block py-1 text-navy">
              {settings['contact.email']}
            </a>
          ) : null}
          <div className="flex flex-col gap-1 pt-3">
            <Link href="/privacy" className="py-1 text-muted hover:text-navy">
              {t('privacy')}
            </Link>
            <Link href="/terms" className="py-1 text-muted hover:text-navy">
              {t('terms')}
            </Link>
          </div>
        </div>
      </div>
      <p className="border-t border-line py-5 text-center text-xs text-muted">
        © {new Date().getFullYear()} {t('rights')}
      </p>
    </footer>
  );
}
