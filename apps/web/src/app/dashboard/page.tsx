'use client';

import { ArrowRight, Building2, Mail, Settings, ShieldCheck, UserCheck, Users } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { AppShell } from '@/components/layout/app-shell';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { ApiError, apiRequest, resolveApiAssetUrl } from '@/lib/api';
import { AuthUser } from '@/types/auth';
import { DashboardSummary } from '@/types/organisation';

export default function DashboardPage() {
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function load() {
      try {
        const me = await apiRequest<{ user: AuthUser }>('/auth/me');
        if (!active) return;
        setUser(me.user);

        if (me.user.organisationId) {
          const dashboard = await apiRequest<DashboardSummary>('/organisations/dashboard');
          if (!active) return;
          setSummary(dashboard);
        }
      } catch (err) {
        if (!active) return;
        if (err instanceof ApiError && err.status === 401) {
          router.replace('/login');
          return;
        }
        setError(err instanceof ApiError ? err.message : 'Unable to load dashboard.');
      } finally {
        if (active) setLoading(false);
      }
    }

    load();
    return () => {
      active = false;
    };
  }, [router]);

  if (loading) {
    return (
      <main className="mx-auto max-w-6xl space-y-4 px-4 py-10 sm:px-6">
        <div className="h-8 w-56 animate-pulse rounded-lg bg-slate-200" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 animate-pulse rounded-xl border border-border-subtle bg-surface" />
          ))}
        </div>
      </main>
    );
  }

  if (error || !user) {
    return (
      <main className="mx-auto max-w-xl px-4 py-16 sm:px-6">
        <Alert variant="error" title="Session unavailable">
          {error ?? 'Please sign in again to access PayFlow.'}
        </Alert>
      </main>
    );
  }

  const canManageOrg = user.role === 'ORGANISATION_OWNER' || user.role === 'COMPANY_ADMIN';
  const logoSrc = resolveApiAssetUrl(summary?.organisation.logoUrl);

  return (
    <AppShell
      user={user}
      pageTitle={`Welcome back, ${user.firstName}`}
      pageDescription="Overview of your organisation workspace and account status."
    >
      {!user.emailVerifiedAt && (
        <Alert variant="warning" title="Email verification pending">
          Please verify your email address ({user.email}) using the link sent to your inbox.
        </Alert>
      )}

      {summary && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card className="space-y-2">
              <div className="flex items-center justify-between text-muted">
                <span className="text-sm font-medium">Team members</span>
                <Users className="h-4 w-4 text-primary" aria-hidden="true" />
              </div>
              <p className="text-2xl font-semibold tabular-nums text-navy">
                {summary.metrics.totalMembers}
              </p>
            </Card>

            <Card className="space-y-2">
              <div className="flex items-center justify-between text-muted">
                <span className="text-sm font-medium">Active accounts</span>
                <UserCheck className="h-4 w-4 text-success" aria-hidden="true" />
              </div>
              <p className="text-2xl font-semibold tabular-nums text-navy">
                {summary.metrics.activeMembers}
              </p>
            </Card>

            <Card className="space-y-2">
              <div className="flex items-center justify-between text-muted">
                <span className="text-sm font-medium">Pending invites</span>
                <Mail className="h-4 w-4 text-warning" aria-hidden="true" />
              </div>
              <p className="text-2xl font-semibold tabular-nums text-navy">
                {summary.metrics.pendingInvitations}
              </p>
            </Card>

            <Card className="space-y-2">
              <div className="flex items-center justify-between text-muted">
                <span className="text-sm font-medium">Payroll currency</span>
                <ShieldCheck className="h-4 w-4 text-primary" aria-hidden="true" />
              </div>
              <p className="text-2xl font-semibold text-navy">{summary.organisation.currency}</p>
              <p className="text-xs text-muted">{summary.organisation.timezone}</p>
            </Card>
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <Card className="space-y-4 lg:col-span-2">
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  {logoSrc ? (
                    <Image
                      src={logoSrc}
                      alt={`${summary.organisation.name} logo`}
                      width={48}
                      height={48}
                      unoptimized
                      className="h-12 w-12 rounded-lg border border-border-subtle object-cover"
                    />
                  ) : (
                    <div className="flex h-12 w-12 items-center justify-center rounded-lg border border-border-subtle bg-primary-tint text-primary">
                      <Building2 className="h-6 w-6" aria-hidden="true" />
                    </div>
                  )}
                  <div>
                    <h2 className="text-base font-semibold text-navy">
                      {summary.organisation.name}
                    </h2>
                    <p className="text-xs text-muted">Code: {summary.organisation.code}</p>
                  </div>
                </div>
                <Badge variant={summary.organisation.isActive ? 'success' : 'danger'}>
                  {summary.organisation.isActive ? 'Active tenant' : 'Inactive'}
                </Badge>
              </div>

              <dl className="grid gap-3 border-t border-border-subtle pt-4 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-xs text-muted">Business email</dt>
                  <dd className="mt-0.5 font-medium text-ink">{summary.organisation.email}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted">Country</dt>
                  <dd className="mt-0.5 font-medium text-ink">{summary.organisation.country}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted">Payroll frequency</dt>
                  <dd className="mt-0.5 font-medium capitalize text-ink">
                    {summary.organisation.payrollFrequency.toLowerCase()}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted">Default pay day</dt>
                  <dd className="mt-0.5 font-medium tabular-nums text-ink">
                    Day {summary.organisation.defaultPayDay}
                  </dd>
                </div>
              </dl>
            </Card>

            <Card className="space-y-3">
              <h2 className="text-base font-semibold text-navy">Quick actions</h2>
              {canManageOrg ? (
                <div className="space-y-2">
                  <Link
                    href="/settings/organisation"
                    className="flex items-center justify-between rounded-lg border border-border-subtle px-3.5 py-2.5 text-sm font-medium text-ink transition-colors hover:bg-primary-tint"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Settings className="h-4 w-4 text-primary" aria-hidden="true" />
                      Organisation settings
                    </span>
                    <ArrowRight className="h-4 w-4 text-muted" aria-hidden="true" />
                  </Link>
                  <Link
                    href="/team"
                    className="flex items-center justify-between rounded-lg border border-border-subtle px-3.5 py-2.5 text-sm font-medium text-ink transition-colors hover:bg-primary-tint"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Users className="h-4 w-4 text-primary" aria-hidden="true" />
                      Manage team & invites
                    </span>
                    <ArrowRight className="h-4 w-4 text-muted" aria-hidden="true" />
                  </Link>
                </div>
              ) : (
                <div className="space-y-2">
                  <Link
                    href="/my-payslips"
                    className="flex items-center justify-between rounded-lg border border-border-subtle px-3.5 py-2.5 text-sm font-medium text-ink transition-colors hover:bg-primary-tint"
                  >
                    <span className="inline-flex items-center gap-2">
                      <ShieldCheck className="h-4 w-4 text-primary" aria-hidden="true" />
                      My payslips & salary
                    </span>
                    <ArrowRight className="h-4 w-4 text-muted" aria-hidden="true" />
                  </Link>
                  <Link
                    href="/attendance"
                    className="flex items-center justify-between rounded-lg border border-border-subtle px-3.5 py-2.5 text-sm font-medium text-ink transition-colors hover:bg-primary-tint"
                  >
                    <span className="inline-flex items-center gap-2">
                      <UserCheck className="h-4 w-4 text-primary" aria-hidden="true" />
                      Attendance & leave
                    </span>
                    <ArrowRight className="h-4 w-4 text-muted" aria-hidden="true" />
                  </Link>
                  <Link
                    href="/notifications"
                    className="flex items-center justify-between rounded-lg border border-border-subtle px-3.5 py-2.5 text-sm font-medium text-ink transition-colors hover:bg-primary-tint"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Mail className="h-4 w-4 text-primary" aria-hidden="true" />
                      Notifications
                    </span>
                    <ArrowRight className="h-4 w-4 text-muted" aria-hidden="true" />
                  </Link>
                </div>
              )}
            </Card>
          </div>
        </>
      )}
    </AppShell>
  );
}
