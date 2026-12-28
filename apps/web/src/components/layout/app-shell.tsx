'use client';

import {
  BarChart3,
  Bell,
  Briefcase,
  Building2,
  Calculator,
  CalendarClock,
  CheckSquare,
  CreditCard,
  FileText,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  ShieldCheck,
  UserCheck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { apiRequest } from '@/lib/api';
import { cn } from '@/lib/utils';
import { AuthUser, ROLE_LABELS, UserRole } from '@/types/auth';

interface NavItem {
  label: string;
  href: string;
  icon: typeof LayoutDashboard;
  allowedRoles?: UserRole[];
}

const NAV_ITEMS: NavItem[] = [
  { label: 'Overview', href: '/dashboard', icon: LayoutDashboard },
  {
    label: 'Employees',
    href: '/employees',
    icon: UserCheck,
    allowedRoles: [
      'ORGANISATION_OWNER',
      'COMPANY_ADMIN',
      'HR_OFFICER',
      'PAYROLL_OFFICER',
      'MANAGER_APPROVER',
    ],
  },
  {
    label: 'Departments',
    href: '/departments',
    icon: Briefcase,
    allowedRoles: [
      'ORGANISATION_OWNER',
      'COMPANY_ADMIN',
      'HR_OFFICER',
      'PAYROLL_OFFICER',
      'MANAGER_APPROVER',
    ],
  },
  {
    label: 'Salaries & Rules',
    href: '/salaries',
    icon: Wallet,
    allowedRoles: [
      'ORGANISATION_OWNER',
      'COMPANY_ADMIN',
      'PAYROLL_OFFICER',
      'MANAGER_APPROVER',
    ],
  },
  {
    label: 'Payroll',
    href: '/payroll',
    icon: Calculator,
    allowedRoles: [
      'ORGANISATION_OWNER',
      'COMPANY_ADMIN',
      'PAYROLL_OFFICER',
      'MANAGER_APPROVER',
    ],
  },
  {
    label: 'Approvals',
    href: '/approvals',
    icon: CheckSquare,
    allowedRoles: ['ORGANISATION_OWNER', 'COMPANY_ADMIN', 'MANAGER_APPROVER'],
  },
  {
    label: 'Payments',
    href: '/payments',
    icon: CreditCard,
    allowedRoles: [
      'ORGANISATION_OWNER',
      'COMPANY_ADMIN',
      'PAYROLL_OFFICER',
      'MANAGER_APPROVER',
    ],
  },
  {
    label: 'My Payslips',
    href: '/my-payslips',
    icon: FileText,
  },
  {
    label: 'Attendance & Leave',
    href: '/attendance',
    icon: CalendarClock,
    allowedRoles: [
      'ORGANISATION_OWNER',
      'COMPANY_ADMIN',
      'HR_OFFICER',
      'MANAGER_APPROVER',
      'EMPLOYEE',
    ],
  },
  {
    label: 'Reports',
    href: '/reports',
    icon: BarChart3,
    allowedRoles: [
      'ORGANISATION_OWNER',
      'COMPANY_ADMIN',
      'PAYROLL_OFFICER',
      'MANAGER_APPROVER',
    ],
  },
  {
    label: 'Notifications',
    href: '/notifications',
    icon: Bell,
  },
  {
    label: 'Audit Logs',
    href: '/audit-logs',
    icon: History,
    allowedRoles: ['ORGANISATION_OWNER', 'COMPANY_ADMIN'],
  },
  {
    label: 'Team & Invites',
    href: '/team',
    icon: Users,
    allowedRoles: ['ORGANISATION_OWNER', 'COMPANY_ADMIN'],
  },
  {
    label: 'Organisation',
    href: '/settings/organisation',
    icon: Settings,
    allowedRoles: ['ORGANISATION_OWNER', 'COMPANY_ADMIN'],
  },
];

interface AppShellProps {
  user: AuthUser;
  pageTitle: string;
  pageDescription?: string;
  headerAction?: React.ReactNode;
  children: React.ReactNode;
}

export function AppShell({
  user,
  pageTitle,
  pageDescription,
  headerAction,
  children,
}: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    let active = true;
    apiRequest<{ unreadCount: number }>('/notifications/unread-count')
      .then((res) => {
        if (active) setUnreadCount(res.unreadCount);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [pathname]);

  const visibleItems = NAV_ITEMS.filter(
    (item) => !item.allowedRoles || item.allowedRoles.includes(user.role),
  );

  async function handleLogout() {
    setSigningOut(true);
    try {
      await apiRequest('/auth/logout', { method: 'POST' });
    } finally {
      router.push('/login');
      router.refresh();
    }
  }

  return (
    <div className="flex min-h-screen bg-page">
      {/* Desktop sidebar */}
      <aside
        className={cn(
          'hidden shrink-0 flex-col bg-navy text-slate-200 transition-[width] duration-200 md:flex',
          collapsed ? 'w-[72px]' : 'w-64',
        )}
      >
        <div className="flex h-16 items-center justify-between border-b border-white/10 px-4">
          <Link href="/dashboard" className="flex items-center gap-2.5 overflow-hidden">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary text-white">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            </span>
            {!collapsed && (
              <span className="truncate text-lg font-semibold tracking-tight text-white">
                PayFlow
              </span>
            )}
          </Link>
          <button
            type="button"
            onClick={() => setCollapsed((prev) => !prev)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
          >
            {collapsed ? (
              <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
            ) : (
              <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>

        <nav aria-label="Primary navigation" className="flex-1 space-y-1 p-3">
          {visibleItems.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                title={collapsed ? item.label : undefined}
                className={cn(
                  'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors',
                  active
                    ? 'bg-primary text-white'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white',
                  collapsed && 'justify-center px-0',
                )}
              >
                <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
                {!collapsed && <span className="flex-1 truncate">{item.label}</span>}
                {!collapsed && item.href === '/notifications' && unreadCount > 0 && (
                  <span className="rounded-full bg-danger px-2 py-0.5 text-[11px] font-semibold tabular-nums text-white">
                    {unreadCount > 99 ? '99+' : unreadCount}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-white/10 p-3">
          <div className={cn('flex items-center gap-2.5 px-2 py-2', collapsed && 'justify-center')}>
            <Building2 className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
            {!collapsed && (
              <div className="min-w-0">
                <p className="truncate text-xs font-medium text-white">
                  {user.organisationName ?? 'Platform'}
                </p>
                <p className="truncate text-[11px] text-slate-400">{ROLE_LABELS[user.role]}</p>
              </div>
            )}
          </div>
        </div>
      </aside>

      {/* Mobile navigation drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden" role="dialog" aria-modal="true">
          <div
            className="fixed inset-0 bg-navy/50"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 flex w-64 flex-col bg-navy text-slate-200">
            <div className="flex h-16 items-center justify-between border-b border-white/10 px-4">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-white">
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="text-lg font-semibold text-white">PayFlow</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Close navigation menu"
                className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            <nav aria-label="Mobile navigation" className="flex-1 space-y-1 p-3">
              {visibleItems.map((item) => {
                const Icon = item.icon;
                const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileOpen(false)}
                    className={cn(
                      'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors',
                      active
                        ? 'bg-primary text-white'
                        : 'text-slate-300 hover:bg-white/10 hover:text-white',
                    )}
                  >
                    <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
                    <span className="flex-1">{item.label}</span>
                    {item.href === '/notifications' && unreadCount > 0 && (
                      <span className="rounded-full bg-danger px-2 py-0.5 text-[11px] font-semibold tabular-nums text-white">
                        {unreadCount > 99 ? '99+' : unreadCount}
                      </span>
                    )}
                  </Link>
                );
              })}
            </nav>
          </div>
        </div>
      )}

      {/* Main area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-border-subtle bg-surface px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="rounded-lg p-2 text-ink hover:bg-slate-100 md:hidden"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="truncate text-sm font-semibold text-navy">
                  {user.organisationName ?? 'PayFlow Platform'}
                </span>
                <Badge variant="info" className="hidden sm:inline-flex">
                  {ROLE_LABELS[user.role]}
                </Badge>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span className="hidden text-sm text-muted sm:inline">
              {user.firstName} {user.lastName}
            </span>
            <Button variant="outline" size="sm" isLoading={signingOut} onClick={handleLogout}>
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Sign out</span>
            </Button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 space-y-6 px-4 py-6 sm:px-6 sm:py-8">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <h1 className="text-2xl font-semibold tracking-tight text-navy">{pageTitle}</h1>
              {pageDescription && <p className="mt-1 text-sm text-muted">{pageDescription}</p>}
            </div>
            {headerAction && <div className="shrink-0">{headerAction}</div>}
          </div>

          {children}
        </main>
      </div>
    </div>
  );
}
