'use client';

import { Search } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { AppShell } from '@/components/layout/app-shell';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { ApiError, apiRequest } from '@/lib/api';
import { AuthUser } from '@/types/auth';

interface AuditRow {
  id: string;
  action: string;
  resourceType: string | null;
  resourceId: string | null;
  ipAddress: string | null;
  createdAt: string;
  user: {
    firstName: string;
    lastName: string;
    email: string;
    role: string;
  } | null;
}

export default function AuditLogsPage() {
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [logs, setLogs] = useState<AuditRow[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [pageError, setPageError] = useState<string | null>(null);

  const loadLogs = useCallback(async (actionQuery: string) => {
    const query = actionQuery.trim() ? `?action=${encodeURIComponent(actionQuery.trim())}` : '';
    const data = await apiRequest<AuditRow[]>(`/audit-logs${query}`);
    setLogs(data);
  }, []);

  useEffect(() => {
    let active = true;

    async function init() {
      try {
        const me = await apiRequest<{ user: AuthUser }>('/auth/me');
        if (!active) return;
        setUser(me.user);
        await loadLogs('');
      } catch (err) {
        if (!active) return;
        if (err instanceof ApiError && err.status === 401) {
          router.replace('/login');
          return;
        }
        setPageError(err instanceof ApiError ? err.message : 'Unable to load audit logs.');
      } finally {
        if (active) setLoading(false);
      }
    }

    init();
    return () => {
      active = false;
    };
  }, [router, loadLogs]);

  useEffect(() => {
    if (!user || pageError) return;
    const timer = setTimeout(() => {
      loadLogs(search).catch(() => {});
    }, 250);
    return () => clearTimeout(timer);
  }, [search, user, pageError, loadLogs]);

  if (loading) {
    return (
      <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
        <div className="h-64 animate-pulse rounded-xl border border-border-subtle bg-surface" />
      </main>
    );
  }

  if (!user) return null;

  return (
    <AppShell
      user={user}
      pageTitle="Audit logs"
      pageDescription="Append-only record of security, user, payroll, approval, and payment actions."
    >
      {pageError ? (
        <Alert variant="error" title="Access restricted">
          {pageError}
        </Alert>
      ) : (
        <div className="space-y-4">
          <Card className="p-4">
            <div className="relative max-w-md">
              <Search
                className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted"
                aria-hidden="true"
              />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter by action (e.g. PAYROLL_APPROVED)..."
                aria-label="Filter audit logs by action"
                className="block h-10 w-full rounded-lg border border-border-subtle bg-surface pl-9 pr-3 text-sm text-ink placeholder:text-muted focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              />
            </div>
          </Card>

          <Card className="overflow-hidden p-0">
            {logs.length === 0 ? (
              <p className="px-6 py-8 text-center text-sm text-muted">No matching audit records.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border-subtle bg-slate-50 text-xs font-medium uppercase tracking-wide text-muted">
                    <tr>
                      <th className="px-4 py-3">Timestamp</th>
                      <th className="px-4 py-3">Action</th>
                      <th className="px-4 py-3">User</th>
                      <th className="px-4 py-3">Resource</th>
                      <th className="px-4 py-3">IP address</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle">
                    {logs.map((log) => (
                      <tr key={log.id}>
                        <td className="whitespace-nowrap px-4 py-3 text-xs tabular-nums text-muted">
                          {new Date(log.createdAt).toLocaleString()}
                        </td>
                        <td className="px-4 py-3">
                          <Badge variant="info">{log.action}</Badge>
                        </td>
                        <td className="px-4 py-3 text-ink">
                          {log.user ? `${log.user.firstName} ${log.user.lastName}` : 'System'}
                        </td>
                        <td className="px-4 py-3 text-xs text-muted">
                          {log.resourceType ?? '—'}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-muted">
                          {log.ipAddress ?? '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}
    </AppShell>
  );
}
