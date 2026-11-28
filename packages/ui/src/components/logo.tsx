import type { SVGProps } from 'react';

/**
 * Placeholder مؤقت للوجو (قطرة دم زرقا، جواها عصا راعي بيضا ونقطة دم حمرا).
 * هيتبدل بملف الـ SVG الرسمي لما يتسلم.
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
