import * as React from 'react';
import { cn } from '@/lib/utils';

export type InputProps = React.InputHTMLAttributes<HTMLInputElement>;

const Input = React.forwardRef<HTMLInputElement, InputProps>(({ className, ...props }, ref) => {
  return (
    <input
      ref={ref}
      className={cn(
        'flex h-11 w-full rounded-2xl border border-border bg-card px-4 py-2.5 text-[15px] text-text shadow-card outline-none ring-accent/30 transition focus-visible:ring',
        className
      )}
      {...props}
    />
  );
});
Input.displayName = 'Input';

export { Input };
