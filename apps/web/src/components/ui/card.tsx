import { cn } from '@/lib/utils';

export function Card({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn('rounded-xl border border-border-subtle bg-surface p-6 shadow-xs', className)}>
      {children}
    </div>
  );
}
