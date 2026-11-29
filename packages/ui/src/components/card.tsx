import type { HTMLAttributes } from 'react';
import { cn } from '../lib/cn';

/** كارت بزوايا دائرية وحدود خفيفة، من غير ظل */
export function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn('rounded-card border border-line bg-white p-5', className)} {...props} />
  );
}
