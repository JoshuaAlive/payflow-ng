import { forwardRef, SelectHTMLAttributes, useId } from 'react';
import { cn } from '@/lib/utils';

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  error?: string;
  helperText?: string;
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(
  ({ className, label, error, helperText, id, children, ...props }, ref) => {
    const generatedId = useId();
    const selectId = id ?? generatedId;

    return (
      <div className="space-y-1.5">
        {label && (
          <label htmlFor={selectId} className="block text-sm font-medium text-ink">
            {label}
          </label>
        )}
        <select
          ref={ref}
          id={selectId}
          aria-invalid={Boolean(error)}
          aria-describedby={
            error ? `${selectId}-error` : helperText ? `${selectId}-helper` : undefined
          }
          className={cn(
            'block h-10 w-full rounded-lg border bg-surface px-3 text-sm text-ink',
            'transition-colors duration-150 focus:outline-none focus:ring-2',
            error
              ? 'border-danger focus:border-danger focus:ring-danger/20'
              : 'border-border-subtle focus:border-primary focus:ring-primary/20',
            'disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-muted',
            className,
          )}
          {...props}
        >
          {children}
        </select>
        {error ? (
          <p id={`${selectId}-error`} role="alert" className="text-xs font-medium text-danger">
            {error}
          </p>
        ) : helperText ? (
          <p id={`${selectId}-helper`} className="text-xs text-muted">
            {helperText}
          </p>
        ) : null}
      </div>
    );
  },
);

Select.displayName = 'Select';
