import { useId } from 'react';
import { cn } from '../lib/cn';

interface OtpInputProps {
  value: string;
  onChange: (value: string) => void;
  label?: string;
  error?: string | null;
  autoFocus?: boolean;
  disabled?: boolean;
}

/** خانة كود التحقق: 6 أرقام، والموبايل بيقترح الكود من الرسالة أوتوماتيك */
export function OtpInput({
  value,
  onChange,
  label = 'كود التحقق',
  error,
  autoFocus,
  disabled,
}: OtpInputProps) {
  const id = useId();
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium text-navy">
        {label}
      </label>
      <input
        id={id}
        dir="ltr"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]*"
        maxLength={6}
        autoFocus={autoFocus}
        disabled={disabled}
        aria-invalid={!!error}
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, 6))}
        className={cn(
          'block w-full min-h-14 rounded-xl border border-line bg-white px-4 text-center text-2xl font-medium tracking-[0.5em] text-navy focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20',
          error && 'border-blood',
        )}
      />
      {error ? (
        <p role="alert" className="text-sm text-blood">
          {error}
        </p>
      ) : null}
    </div>
  );
}
