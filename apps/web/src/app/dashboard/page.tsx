'use client';

import { Building2, LogOut, ShieldCheck, UserCircle2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ApiError, apiRequest } from '@/lib/api';
import { AuthUser, ROLE_LABELS } from '@/types/auth';

export default function DashboardPage() {
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    let active = true;

    apiRequest<{ user: AuthUser }>('/auth/me')
      .then((res) => {
        if (!active) return;
        setUser(res.user);
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof ApiError && err.status === 401) {
          router.replace('/login');
          return;
        }
        setError(err instanceof ApiError ? err.message : 'Unable to load your account.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [router]);

  async function handleLogout() {
    setSigningOut(true);
    try {
      await apiRequest('/auth/logout', { method: 'POST' });
    } finally {
      router.push('/login');
      router.refresh();
    }
  }

  if (loading) {
    return (
      <main className="mx-auto max-w-4xl px-4 py-12 sm:px-6">
        <div className="h-40 animate-pulse rounded-xl border border-border-subtle bg-surface" />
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

  return (
    <div className="min-h-screen bg-page">
      <header className="border-b border-border-subtle bg-surface">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <div className="inline-flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-navy text-white">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="text-lg font-semibold tracking-tight text-navy">PayFlow</span>
          </div>

          <div className="flex items-center gap-3">
            <span className="hidden text-sm text-muted sm:inline">
              {user.firstName} {user.lastName}
            </span>
            <Button variant="outline" size="sm" isLoading={signingOut} onClick={handleLogout}>
              <LogOut className="h-4 w-4" aria-hidden="true" />
              Sign out
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-10 sm:px-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-navy">
            Welcome back, {user.firstName}
          </h1>
          <p className="mt-1 text-sm text-muted">
            Your PayFlow account is authenticated. Full organisation management arrives in Iteration
            3.
          </p>
        </div>

        {!user.emailVerifiedAt && (
          <Alert variant="warning" title="Email verification pending">
            Please verify your email address ({user.email}) using the link sent to your inbox.
          </Alert>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <Card className="space-y-3">
            <div className="flex items-center gap-2 text-navy">
              <UserCircle2 className="h-5 w-5 text-primary" aria-hidden="true" />
              <h2 className="text-base font-semibold">Account details</h2>
            </div>
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between gap-4">
                <dt className="text-muted">Email</dt>
                <dd className="font-medium text-ink">{user.email}</dd>
              </div>
              <div className="flex items-center justify-between gap-4">
                <dt className="text-muted">Role</dt>
                <dd>
                  <Badge variant="info">{ROLE_LABELS[user.role]}</Badge>
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4">
                <dt className="text-muted">Account status</dt>
                <dd>
                  <Badge variant={user.status === 'ACTIVE' ? 'success' : 'warning'}>
                    {user.status === 'ACTIVE' ? 'Active' : 'Pending verification'}
                  </Badge>
                </dd>
              </div>
            </dl>
          </Card>

          <Card className="space-y-3">
            <div className="flex items-center gap-2 text-navy">
              <Building2 className="h-5 w-5 text-primary" aria-hidden="true" />
              <h2 className="text-base font-semibold">Organisation context</h2>
            </div>
            <p className="text-sm text-ink">
              {user.organisationName ?? 'No organisation assigned'}
            </p>
            <p className="text-xs text-muted">
              Organisation profile, logo upload, currency/timezone settings, and team management
              will be added in Iteration 3.
            </p>
          </Card>
        </div>
      </main>
    </div>
  );
}
