import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from '../lib/cn';

export function Spinner({ className }: { className?: string }) {
  return (
    <span
      role="status"
      aria-label="جاري التحميل"
      className={cn(
        'inline-block size-5 animate-spin rounded-full border-2 border-current border-e-transparent',
        className,
      )}
    />
  );
}

const tones = {
  info: 'border-brand/30 bg-brand/5 text-navy',
  error: 'border-blood/30 bg-blood/5 text-navy',
  success: 'border-whatsapp/30 bg-whatsapp/5 text-navy',
  neutral: 'border-line bg-surface text-muted',
} as const;

export function Alert({
  tone = 'info',
  className,
  children,
  ...props
}: { tone?: keyof typeof tones; children: ReactNode } & HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={cn('rounded-xl border px-4 py-3 text-sm leading-relaxed', tones[tone], className)}
      {...props}
    >
      {children}
    </div>
  );
}

const badgeTones = {
  neutral: 'bg-surface text-muted',
  brand: 'bg-brand/10 text-brand',
  navy: 'bg-navy text-white',
  success: 'bg-whatsapp/10 text-whatsapp',
  danger: 'bg-blood/10 text-blood',
  warning: 'bg-amber-100 text-amber-800',
} as const;
export type BadgeTone = keyof typeof badgeTones;

export function Badge({
  tone = 'neutral',
  className,
  children,
}: {
  tone?: BadgeTone;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap',
        badgeTones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

/** حالة فاضية بتوجّه المستخدم للخطوة الجاية */
export function EmptyState({
  title,
  action,
  className,
}: {
  title: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'rounded-card border border-dashed border-line px-5 py-8 text-center',
        className,
      )}
    >
      <p className="text-muted">{title}</p>
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}
