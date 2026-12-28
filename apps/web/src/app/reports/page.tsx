'use client';

import { BarChart3, Download } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { AppShell } from '@/components/layout/app-shell';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { API_BASE_URL, ApiError, apiRequest } from '@/lib/api';
import { formatCurrency, formatDate } from '@/lib/format';
import { AuthUser } from '@/types/auth';

interface DashboardMetrics {
  totalEmployees: number;
  activeEmployees: number;
  pendingApprovals: number;
  successfulPayments: number;
  failedPayments: number;
  latestPayroll: {
    periodName: string;
    totalGross: number;
    totalDeductions: number;
    totalNet: number;
    totalTax: number;
    totalEmployeePension: number;
    totalEmployerPension: number;
  } | null;
}

interface MonthlyRow {
  id: string;
  periodName: string;
  payDate: string;
  status: string;
  employeeCount: number;
  totalGross: number;
  totalTax: number;
  totalEmployeePension: number;
  totalEmployerPension: number;
  totalDeductions: number;
  totalNet: number;
}

interface DepartmentRow {
  departmentId: string | null;
  departmentName: string;
  employeeCount: number;
  totalGross: number;
  totalDeductions: number;
  totalNet: number;
}

export default function ReportsPage() {
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [metrics, setMetrics] = useState<DashboardMetrics | null>(null);
  const [monthly, setMonthly] = useState<MonthlyRow[]>([]);
  const [departments, setDepartments] = useState<DepartmentRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [pageError, setPageError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function load() {
      try {
        const me = await apiRequest<{ user: AuthUser }>('/auth/me');
        if (!active) return;
        setUser(me.user);

        const [m, mon, dep] = await Promise.all([
          apiRequest<DashboardMetrics>('/reports/dashboard'),
          apiRequest<MonthlyRow[]>('/reports/monthly-payroll'),
          apiRequest<DepartmentRow[]>('/reports/department-payroll'),
        ]);
        if (!active) return;
        setMetrics(m);
        setMonthly(mon);
        setDepartments(dep);
      } catch (err) {
        if (!active) return;
        if (err instanceof ApiError && err.status === 401) {
          router.replace('/login');
          return;
        }
        setPageError(err instanceof ApiError ? err.message : 'Unable to load reports.');
      } finally {
        if (active) setLoading(false);
      }
    }

    load();
    return () => {
      active = false;
    };
  }, [router]);

  function handleExportCsv() {
    window.open(`${API_BASE_URL}/reports/export/monthly-csv`, '_blank', 'noopener,noreferrer');
  }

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
      pageTitle="Reports & analytics"
      pageDescription="Verified payroll totals, tax & pension summaries, department breakdowns, and CSV exports."
      headerAction={
        !pageError && (
          <Button variant="outline" size="sm" onClick={handleExportCsv}>
            <Download className="h-4 w-4" aria-hidden="true" />
            Export Excel (CSV)
          </Button>
        )
      }
    >
      {pageError || !metrics ? (
        <Alert variant="error" title="Access restricted">
          {pageError ?? 'Unable to load report metrics.'}
        </Alert>
      ) : (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card className="space-y-1">
              <p className="text-xs font-medium text-muted">Active / total employees</p>
              <p className="text-xl font-semibold tabular-nums text-navy">
                {metrics.activeEmployees} / {metrics.totalEmployees}
              </p>
            </Card>
            <Card className="space-y-1">
              <p className="text-xs font-medium text-muted">Pending approvals</p>
              <p className="text-xl font-semibold tabular-nums text-warning">
                {metrics.pendingApprovals}
              </p>
            </Card>
            <Card className="space-y-1">
              <p className="text-xs font-medium text-muted">Successful transfers</p>
              <p className="text-xl font-semibold tabular-nums text-success">
                {metrics.successfulPayments}
              </p>
            </Card>
            <Card className="space-y-1">
              <p className="text-xs font-medium text-muted">Failed transfers</p>
              <p className="text-xl font-semibold tabular-nums text-danger">
                {metrics.failedPayments}
              </p>
            </Card>
          </div>

          {metrics.latestPayroll && (
            <Card className="space-y-3">
              <div className="flex items-center gap-2">
                <BarChart3 className="h-5 w-5 text-primary" aria-hidden="true" />
                <h2 className="text-base font-semibold text-navy">
                  Latest approved payroll — {metrics.latestPayroll.periodName}
                </h2>
              </div>
              <div className="grid gap-4 sm:grid-cols-4">
                <div>
                  <p className="text-xs text-muted">Gross payroll</p>
                  <p className="text-lg font-semibold tabular-nums text-navy">
                    {formatCurrency(metrics.latestPayroll.totalGross)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-muted">PAYE tax</p>
                  <p className="text-lg font-semibold tabular-nums text-danger">
                    {formatCurrency(metrics.latestPayroll.totalTax)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-muted">Pension (Emp / Er)</p>
                  <p className="text-lg font-semibold tabular-nums text-ink">
                    {formatCurrency(metrics.latestPayroll.totalEmployeePension)}
                  </p>
                  <p className="text-[11px] tabular-nums text-muted">
                    Er: {formatCurrency(metrics.latestPayroll.totalEmployerPension)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-muted">Net pay</p>
                  <p className="text-lg font-semibold tabular-nums text-success">
                    {formatCurrency(metrics.latestPayroll.totalNet)}
                  </p>
                </div>
              </div>
            </Card>
          )}

          <Card className="overflow-hidden p-0">
            <div className="border-b border-border-subtle px-6 py-4">
              <h2 className="text-base font-semibold text-navy">Monthly payroll report</h2>
            </div>
            {monthly.length === 0 ? (
              <p className="px-6 py-8 text-center text-sm text-muted">
                No payroll runs recorded yet.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border-subtle bg-slate-50 text-xs font-medium uppercase tracking-wide text-muted">
                    <tr>
                      <th className="px-4 py-3">Period</th>
                      <th className="px-4 py-3">Employees</th>
                      <th className="px-4 py-3 text-right">Gross</th>
                      <th className="px-4 py-3 text-right">PAYE</th>
                      <th className="px-4 py-3 text-right">Pension</th>
                      <th className="px-4 py-3 text-right">Net pay</th>
                      <th className="px-4 py-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle">
                    {monthly.map((row) => (
                      <tr key={row.id}>
                        <td className="px-4 py-3">
                          <p className="font-medium text-ink">{row.periodName}</p>
                          <p className="text-xs text-muted">{formatDate(row.payDate)}</p>
                        </td>
                        <td className="px-4 py-3 tabular-nums text-ink">{row.employeeCount}</td>
                        <td className="px-4 py-3 text-right tabular-nums text-ink">
                          {formatCurrency(row.totalGross)}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-danger">
                          {formatCurrency(row.totalTax)}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-muted">
                          {formatCurrency(row.totalEmployeePension)}
                        </td>
                        <td className="px-4 py-3 text-right font-semibold tabular-nums text-navy">
                          {formatCurrency(row.totalNet)}
                        </td>
                        <td className="px-4 py-3">
                          <Badge variant={row.status === 'PAID' ? 'success' : 'info'}>
                            {row.status}
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Card className="overflow-hidden p-0">
            <div className="border-b border-border-subtle px-6 py-4">
              <h2 className="text-base font-semibold text-navy">Department payroll summary</h2>
            </div>
            {departments.length === 0 ? (
              <p className="px-6 py-8 text-center text-sm text-muted">
                No department payroll data available yet.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border-subtle bg-slate-50 text-xs font-medium uppercase tracking-wide text-muted">
                    <tr>
                      <th className="px-6 py-3">Department</th>
                      <th className="px-6 py-3">Records</th>
                      <th className="px-6 py-3 text-right">Gross</th>
                      <th className="px-6 py-3 text-right">Deductions</th>
                      <th className="px-6 py-3 text-right">Net pay</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle">
                    {departments.map((d) => (
                      <tr key={d.departmentName}>
                        <td className="px-6 py-3 font-medium text-ink">{d.departmentName}</td>
                        <td className="px-6 py-3 tabular-nums text-ink">{d.employeeCount}</td>
                        <td className="px-6 py-3 text-right tabular-nums text-ink">
                          {formatCurrency(d.totalGross)}
                        </td>
                        <td className="px-6 py-3 text-right tabular-nums text-danger">
                          {formatCurrency(d.totalDeductions)}
                        </td>
                        <td className="px-6 py-3 text-right font-semibold tabular-nums text-navy">
                          {formatCurrency(d.totalNet)}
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
