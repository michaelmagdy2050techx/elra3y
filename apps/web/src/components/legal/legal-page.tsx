import type { LegalSection } from '@/content/legal.ar';

export function LegalPage({
  title,
  updated,
  sections,
}: {
  title: string;
  updated: string;
  sections: LegalSection[];
}) {
  return (
    <article className="mx-auto max-w-3xl px-4 py-10">
      <h1 className="text-3xl font-bold text-navy">{title}</h1>
      <p className="mt-2 text-sm text-muted">
        آخر تحديث: <time dateTime={updated}>{updated}</time>
      </p>
      {sections.map((s) => (
        <section key={s.title} className="mt-8">
          <h2 className="text-xl font-bold text-navy">{s.title}</h2>
          <div className="mt-3 space-y-3 leading-loose text-navy">
            {s.paragraphs.map((p) => (
              <p key={p}>{p}</p>
            ))}
          </div>
        </section>
      ))}
    </article>
  );
}
