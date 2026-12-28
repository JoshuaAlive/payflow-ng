'use client';

import { AlertTriangle, Calculator, ChevronDown, ChevronUp, RefreshCw } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { Fragment, useCallback, useEffect, useState } from 'react';
import { AppShell } from '@/components/layout/app-shell';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Select } from '@/components/ui/select';
import { ApiError, apiRequest } from '@/lib/api';
import { formatCurrency, formatDate } from '@/lib/format';
import { AuthUser } from '@/types/auth';
import {
  PAYROLL_STATUS_LABELS,
  PayrollRun,
  PayrollRunStatus,
} from '@/types/payroll';
import { PayrollPeriod } from '@/types/salary';

function statusBadgeVariant(status: PayrollRunStatus) {
  switch (status) {
    case 'APPROVED':
    case 'PAID':
      return 'success' as const;
    case 'READY_FOR_REVIEW':
    case 'SUBMITTED':
    case 'PAYMENT_PROCESSING':
    case 'PARTIALLY_PAID':
      return 'info' as const;
    case 'REJECTED':
    case 'CANCELLED':
      return 'danger' as const;
    default:
      return 'warning' as const;
  }
}

export default function PayrollPage() {
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [periods, setPeriods] = useState<PayrollPeriod[]>([]);
  const [selectedPeriodId, setSelectedPeriodId] = useState('');
  const [runs, setRuns] = useState<PayrollRun[]>([]);
  const [activeRun, setActiveRun] = useState<PayrollRun | null>(null);
  const [expandedItemId, setExpandedItemId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [calculating, setCalculating] = useState(false);
  const [pageError, setPageError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null,
  );

  const loadRuns = useCallback(async () => {
    const runList = await apiRequest<PayrollRun[]>('/payroll/runs');
    setRuns(runList);
    return runList;
  }, []);

  const loadRunDetail = useCallback(async (runId: string) => {
    const detail = await apiRequest<PayrollRun>(`/payroll/runs/${runId}`);
    setActiveRun(detail);
  }, []);

  useEffect(() => {
    let active = true;

    async function init() {
      try {
        const me = await apiRequest<{ user: AuthUser }>('/auth/me');
        if (!active) return;
        setUser(me.user);

        const [periodList, runList] = await Promise.all([
          apiRequest<PayrollPeriod[]>('/salaries/periods'),
          loadRuns(),
        ]);
        if (!active) return;
        setPeriods(periodList);
        if (periodList[0]) {
          setSelectedPeriodId(periodList[0].id);
        }
        if (runList[0]) {
          await loadRunDetail(runList[0].id);
        }
      } catch (err) {
        if (!active) return;
        if (err instanceof ApiError && err.status === 401) {
          router.replace('/login');
          return;
        }
        setPageError(err instanceof ApiError ? err.message : 'Unable to load payroll data.');
      } finally {
        if (active) setLoading(false);
      }
    }

    init();
    return () => {
      active = false;
    };
  }, [router, loadRuns, loadRunDetail]);

  async function handleCalculate() {
    if (!selectedPeriodId) return;
    setCalculating(true);
    setFeedback(null);
    try {
      const result = await apiRequest<PayrollRun>('/payroll/calculate', {
        method: 'POST',
        body: { payrollPeriodId: selectedPeriodId },
      });
      setActiveRun(result);
      await loadRuns();
      setFeedback({
        type: 'success',
        message: `Calculated payroll for ${result.payrollPeriod.name} (${result.employeeCount} eligible employees).`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Payroll calculation failed.',
      });
    } finally {
      setCalculating(false);
    }
  }

  if (loading) {
    return (
      <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
        <div className="h-64 animate-pulse rounded-xl border border-border-subtle bg-surface" />
      </main>
    );
  }

  if (!user) return null;

  const canCalculate =
    user.role === 'ORGANISATION_OWNER' ||
    user.role === 'COMPANY_ADMIN' ||
    user.role === 'PAYROLL_OFFICER';

  return (
    <AppShell
      user={user}
      pageTitle="Payroll calculation"
      pageDescription="Run server-verified salary calculations using effective-dated salary structures and statutory rules."
    >
      {pageError ? (
        <Alert variant="error" title="Access restricted">
          {pageError}
        </Alert>
      ) : (
        <div className="space-y-6">
          {feedback && (
            <Alert variant={feedback.type === 'success' ? 'success' : 'error'}>
              {feedback.message}
            </Alert>
          )}

          {canCalculate && (
            <Card className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div className="w-full max-w-sm">
                <Select
                  label="Select payroll period"
                  value={selectedPeriodId}
                  onChange={(e) => setSelectedPeriodId(e.target.value)}
                >
                  {periods.length === 0 ? (
                    <option value="">No payroll periods available</option>
                  ) : (
                    periods.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({formatDate(p.startDate)} – {formatDate(p.endDate)})
                      </option>
                    ))
                  )}
                </Select>
              </div>
              <Button
                isLoading={calculating}
                disabled={!selectedPeriodId}
                onClick={handleCalculate}
              >
                {activeRun?.payrollPeriodId === selectedPeriodId ? (
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Calculator className="h-4 w-4" aria-hidden="true" />
                )}
                {activeRun?.payrollPeriodId === selectedPeriodId
                  ? 'Recalculate payroll'
                  : 'Calculate payroll'}
              </Button>
            </Card>
          )}

          {runs.length > 0 && (
            <Card className="space-y-3">
              <h2 className="text-base font-semibold text-navy">Payroll runs</h2>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border-subtle bg-slate-50 text-xs font-medium uppercase tracking-wide text-muted">
                    <tr>
                      <th className="px-4 py-2.5">Period</th>
                      <th className="px-4 py-2.5">Rule</th>
                      <th className="px-4 py-2.5">Employees</th>
                      <th className="px-4 py-2.5 text-right">Total net</th>
                      <th className="px-4 py-2.5">Status</th>
                      <th className="px-4 py-2.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle">
                    {runs.map((run) => (
                      <tr
                        key={run.id}
                        className={activeRun?.id === run.id ? 'bg-primary-tint/50' : ''}
                      >
                        <td className="px-4 py-3 font-medium text-ink">{run.payrollPeriod.name}</td>
                        <td className="px-4 py-3 text-xs text-muted">
                          {run.statutoryRule.name} (v{run.statutoryRule.version})
                        </td>
                        <td className="px-4 py-3 tabular-nums text-ink">{run.employeeCount}</td>
                        <td className="px-4 py-3 text-right font-medium tabular-nums text-navy">
                          {formatCurrency(run.totalNet)}
                        </td>
                        <td className="px-4 py-3">
                          <Badge variant={statusBadgeVariant(run.status)}>
                            {PAYROLL_STATUS_LABELS[run.status]}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => loadRunDetail(run.id)}
                          >
                            View
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}

          {activeRun && (
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Card className="space-y-1">
                  <p className="text-xs font-medium text-muted">Gross payroll</p>
                  <p className="text-xl font-semibold tabular-nums text-navy">
                    {formatCurrency(activeRun.totalGross)}
                  </p>
                </Card>
                <Card className="space-y-1">
                  <p className="text-xs font-medium text-muted">PAYE tax</p>
                  <p className="text-xl font-semibold tabular-nums text-danger">
                    {formatCurrency(activeRun.totalTax)}
                  </p>
                </Card>
                <Card className="space-y-1">
                  <p className="text-xs font-medium text-muted">Employee pension</p>
                  <p className="text-xl font-semibold tabular-nums text-ink">
                    {formatCurrency(activeRun.totalEmployeePension)}
                  </p>
                  <p className="text-[11px] tabular-nums text-muted">
                    Employer: {formatCurrency(activeRun.totalEmployerPension)}
                  </p>
                </Card>
                <Card className="space-y-1">
                  <p className="text-xs font-medium text-muted">Total net pay</p>
                  <p className="text-xl font-semibold tabular-nums text-success">
                    {formatCurrency(activeRun.totalNet)}
                  </p>
                </Card>
              </div>

              {activeRun.calculationIssues && activeRun.calculationIssues.length > 0 && (
                <Alert variant="warning" title="Attention required before submission">
                  <ul className="mt-1 space-y-1 text-xs">
                    {activeRun.calculationIssues.map((issue, idx) => (
                      <li key={idx} className="flex items-start gap-1.5">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>
                          <strong>
                            {issue.employeeNumber} ({issue.employeeName}):
                          </strong>{' '}
                          {issue.message}
                        </span>
                      </li>
                    ))}
                  </ul>
                </Alert>
              )}

              <Card className="overflow-hidden p-0">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-subtle px-6 py-4">
                  <div>
                    <h2 className="text-base font-semibold text-navy">
                      {activeRun.payrollPeriod.name} — Employee breakdowns
                    </h2>
                    <p className="text-xs text-muted">
                      Calculated using {activeRun.statutoryRule.name} (v
                      {activeRun.statutoryRule.version})
                    </p>
                  </div>
                  <Badge variant={statusBadgeVariant(activeRun.status)}>
                    {PAYROLL_STATUS_LABELS[activeRun.status]}
                  </Badge>
                </div>

                {!activeRun.items || activeRun.items.length === 0 ? (
                  <p className="px-6 py-8 text-center text-sm text-muted">
                    No eligible employees were included in this payroll run.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="border-b border-border-subtle bg-slate-50 text-xs font-medium uppercase tracking-wide text-muted">
                        <tr>
                          <th className="px-4 py-3">Employee</th>
                          <th className="px-4 py-3 text-right">Gross</th>
                          <th className="px-4 py-3 text-right">PAYE</th>
                          <th className="px-4 py-3 text-right">Pension</th>
                          <th className="px-4 py-3 text-right">Net pay</th>
                          <th className="px-4 py-3 text-right">Details</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border-subtle">
                        {activeRun.items.map((item) => {
                          const expanded = expandedItemId === item.id;
                          return (
                            <Fragment key={item.id}>
                              <tr className="hover:bg-primary-tint/30">
                                <td className="px-4 py-3">
                                  <p className="font-medium text-ink">
                                    {item.employee.firstName} {item.employee.lastName}
                                  </p>
                                  <p className="text-xs text-muted">
                                    {item.employee.employeeNumber}
                                    {item.employee.department
                                      ? ` · ${item.employee.department.name}`
                                      : ''}
                                  </p>
                                </td>
                                <td className="px-4 py-3 text-right tabular-nums text-ink">
                                  {formatCurrency(item.grossSalary)}
                                </td>
                                <td className="px-4 py-3 text-right tabular-nums text-danger">
                                  {formatCurrency(item.payeTax)}
                                </td>
                                <td className="px-4 py-3 text-right tabular-nums text-muted">
                                  {formatCurrency(item.employeePension)}
                                </td>
                                <td className="px-4 py-3 text-right font-semibold tabular-nums text-navy">
                                  {formatCurrency(item.netSalary)}
                                </td>
                                <td className="px-4 py-3 text-right">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedItemId(expanded ? null : item.id)
                                    }
                                    className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                                  >
                                    {expanded ? (
                                      <>
                                        Hide <ChevronUp className="h-3.5 w-3.5" />
                                      </>
                                    ) : (
                                      <>
                                        Breakdown <ChevronDown className="h-3.5 w-3.5" />
                                      </>
                                    )}
                                  </button>
                                </td>
                              </tr>
                              {expanded && (
                                <tr className="bg-slate-50/70">
                                  <td colSpan={6} className="px-6 py-4">
                                    <div className="grid gap-4 sm:grid-cols-2">
                                      <div>
                                        <p className="text-xs font-semibold uppercase tracking-wide text-muted">
                                          Earnings
                                        </p>
                                        <ul className="mt-2 space-y-1 text-sm">
                                          {item.earningsBreakdown.map((line, i) => (
                                            <li
                                              key={i}
                                              className="flex justify-between gap-4 tabular-nums"
                                            >
                                              <span className="text-ink">{line.name}</span>
                                              <span className="font-medium text-success">
                                                {formatCurrency(line.amount)}
                                              </span>
                                            </li>
                                          ))}
                                        </ul>
                                      </div>
                                      <div>
                                        <p className="text-xs font-semibold uppercase tracking-wide text-muted">
                                          Deductions
                                        </p>
                                        <ul className="mt-2 space-y-1 text-sm">
                                          {item.deductionsBreakdown.map((line, i) => (
                                            <li
                                              key={i}
                                              className="flex justify-between gap-4 tabular-nums"
                                            >
                                              <span className="text-ink">{line.name}</span>
                                              <span className="font-medium text-danger">
                                                -{formatCurrency(line.amount)}
                                              </span>
                                            </li>
                                          ))}
                                        </ul>
                                      </div>
                                    </div>
                                  </td>
                                </tr>
                              )}
                            </Fragment>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </Card>
            </div>
          )}
        </div>
      )}
    </AppShell>
  );
}
