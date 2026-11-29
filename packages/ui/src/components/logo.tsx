import type { SVGProps } from 'react';

/**
 * Placeholder مؤقت للوجو (قطرة دم زرقا، جواها عصا راعي بيضا ونقطة دم حمرا).
 * هيتبدل بملف الـ SVG الرسمي لما يتسلم: استبدل محتوى الـ <svg> بس.
 */
export function LogoMark(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 40 48" role="img" aria-label="معمل الراعي الصالح" {...props}>
      <path d="M20 2C20 2 4 20 4 31a16 16 0 0 0 32 0C36 20 20 2 20 2Z" fill="#1E88D9" />
      <path
        d="M22 40V22a5 5 0 1 0-10 0"
        fill="none"
        stroke="#fff"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <circle cx="27" cy="33" r="3" fill="#E0313B" />
    </svg>
  );
}

/** اللوجو مع الاسم والشعار */
export function Logo({ className, compact = false }: { className?: string; compact?: boolean }) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${className ?? ''}`}>
      <LogoMark className="h-10 w-8 shrink-0" aria-hidden="true" />
      <span className="leading-tight">
        <span className="block text-base font-bold text-navy">معمل الراعي الصالح</span>
        {compact ? null : <span className="block text-xs text-muted">دقة تستحق الثقة</span>}
      </span>
    </span>
  );
}
