import { AlertTriangle, CheckCircle2, Clock, XCircle } from 'lucide-react';
import { cn } from '@/lib/utils';

type BadgeVariant = 'neutral' | 'success' | 'warning' | 'danger' | 'info';

interface BadgeProps {
  variant?: BadgeVariant;
  children: React.ReactNode;
  className?: string;
}

const styles: Record<BadgeVariant, { classes: string; icon?: typeof CheckCircle2 }> = {
  neutral: { classes: 'border-border-subtle bg-slate-100 text-ink' },
  info: { classes: 'border-primary/20 bg-primary-tint text-primary' },
  success: { classes: 'border-success/25 bg-emerald-50 text-success', icon: CheckCircle2 },
  warning: { classes: 'border-warning/30 bg-amber-50 text-warning', icon: Clock },
  danger: { classes: 'border-danger/30 bg-red-50 text-danger', icon: XCircle },
};

export function Badge({ variant = 'neutral', children, className }: BadgeProps) {
  const style = styles[variant];
  const Icon = variant === 'warning' ? AlertTriangle : style.icon;

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium',
        style.classes,
        className,
      )}
    >
      {Icon && <Icon className="h-3.5 w-3.5" aria-hidden="true" />}
      {children}
    </span>
  );
}
