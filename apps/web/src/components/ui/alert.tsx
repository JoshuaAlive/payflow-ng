import { AlertCircle, AlertTriangle, CheckCircle2, Info } from 'lucide-react';
import { cn } from '@/lib/utils';

type AlertVariant = 'info' | 'success' | 'warning' | 'error';

interface AlertProps {
  variant?: AlertVariant;
  title?: string;
  children: React.ReactNode;
  className?: string;
}

const config: Record<AlertVariant, { wrapper: string; icon: typeof Info; role: 'status' | 'alert' }> =
  {
    info: {
      wrapper: 'border-primary/20 bg-primary-tint text-navy',
      icon: Info,
      role: 'status',
    },
    success: {
      wrapper: 'border-success/25 bg-emerald-50 text-emerald-900',
      icon: CheckCircle2,
      role: 'status',
    },
    warning: {
      wrapper: 'border-warning/30 bg-amber-50 text-amber-900',
      icon: AlertTriangle,
      role: 'status',
    },
    error: {
      wrapper: 'border-danger/30 bg-red-50 text-red-900',
      icon: AlertCircle,
      role: 'alert',
    },
  };

export function Alert({ variant = 'info', title, children, className }: AlertProps) {
  const { wrapper, icon: Icon, role } = config[variant];

  return (
    <div
      role={role}
      className={cn('flex items-start gap-2.5 rounded-lg border px-3.5 py-3 text-sm', wrapper, className)}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <div className="space-y-0.5">
        {title && <p className="font-semibold">{title}</p>}
        <div>{children}</div>
      </div>
    </div>
  );
}
