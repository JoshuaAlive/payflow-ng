'use client';

import {
  AlertTriangle,
  Ban,
  Calculator,
  ChevronDown,
  ChevronUp,
  Pencil,
  RefreshCw,
  Send,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { FormEvent, Fragment, useCallback, useEffect, useState } from 'react';
import { AppShell } from '@/components/layout/app-shell';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { ApiError, apiRequest } from '@/lib/api';
import { formatCurrency, formatDate } from '@/lib/format';
import { AuthUser } from '@/types/auth';
import {
  PAYROLL_STATUS_LABELS,
  PayrollItem,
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

const EDITABLE_STATUSES: PayrollRunStatus[] = ['DRAFT', 'READY_FOR_REVIEW', 'REJECTED'];

export default function PayrollPage() {
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [periods, setPeriods] = useState<PayrollPeriod[]>([]);
  const [selectedPeriodId, setSelectedPeriodId] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [runs, setRuns] = useState<PayrollRun[]>([]);
  const [activeRun, setActiveRun] = useState<PayrollRun | null>(null);
  const [expandedItemId, setExpandedItemId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [calculating, setCalculating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [pageError, setPageError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null,
  );

  // Dialog states
  const [submitDialogOpen, setSubmitDialogOpen] = useState(false);
  const [cancelDialogOpen, setCancelDialogOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [adjustTarget, setAdjustTarget] = useState<PayrollItem | null>(null);
  const [adjustBonus, setAdjustBonus] = useState('0');
  const [adjustDeduction, setAdjustDeduction] = useState('0');
  const [adjustNote, setAdjustNote] = useState('');

  const loadRuns = useCallback(async (filter?: string) => {
    const query = filter ? `?status=${encodeURIComponent(filter)}` : '';
    const runList = await apiRequest<PayrollRun[]>(`/payroll/runs${query}`);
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
          loadRuns(''),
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

  useEffect(() => {
    if (!user) return;
    loadRuns(statusFilter).catch(() => {});
  }, [statusFilter, user, loadRuns]);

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
      await loadRuns(statusFilter);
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

  async function handleConfirmSubmit() {
    if (!activeRun) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const updated = await apiRequest<PayrollRun>(`/payroll/runs/${activeRun.id}/submit`, {
        method: 'POST',
      });
      setActiveRun(updated);
      await loadRuns(statusFilter);
      setSubmitDialogOpen(false);
      setFeedback({
        type: 'success',
        message: `Payroll for ${updated.payrollPeriod.name} submitted for managerial approval.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to submit payroll.',
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleConfirmCancel() {
    if (!activeRun) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const updated = await apiRequest<PayrollRun>(`/payroll/runs/${activeRun.id}/cancel`, {
        method: 'POST',
        body: { reason: cancelReason || undefined },
      });
      setActiveRun(updated);
      await loadRuns(statusFilter);
      setCancelDialogOpen(false);
      setCancelReason('');
      setFeedback({
        type: 'success',
        message: `Payroll for ${updated.payrollPeriod.name} has been cancelled.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to cancel payroll run.',
      });
    } finally {
      setSubmitting(false);
    }
  }

  function openAdjustDialog(item: PayrollItem) {
    setAdjustTarget(item);
    setAdjustBonus(String(item.adjustmentBonus ?? 0));
    setAdjustDeduction(String(item.adjustmentDeduction ?? 0));
    setAdjustNote(item.adjustmentNote ?? '');
  }

  async function handleSaveAdjustment(e: FormEvent) {
    e.preventDefault();
    if (!activeRun || !adjustTarget) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const updated = await apiRequest<PayrollRun>(
        `/payroll/runs/${activeRun.id}/items/${adjustTarget.id}/adjust`,
        {
          method: 'PATCH',
          body: {
            adjustmentBonus: Number(adjustBonus) || 0,
            adjustmentDeduction: Number(adjustDeduction) || 0,
            adjustmentNote: adjustNote.trim() || undefined,
          },
        },
      );
      setActiveRun(updated);
      await loadRuns(statusFilter);
      setAdjustTarget(null);
      setFeedback({
        type: 'success',
        message: `Updated adjustment for ${adjustTarget.employee.firstName} ${adjustTarget.employee.lastName} and recalculated totals.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to save adjustment.',
      });
    } finally {
      setSubmitting(false);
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

  const canProcess =
    user.role === 'ORGANISATION_OWNER' ||
    user.role === 'COMPANY_ADMIN' ||
    user.role === 'PAYROLL_OFFICER';

  const isEditableRun = Boolean(activeRun && EDITABLE_STATUSES.includes(activeRun.status));
  const hasBlockingIssues = Boolean(
    activeRun?.calculationIssues && activeRun.calculationIssues.some((i) => i.blocking),
  );

  return (
    <AppShell
      user={user}
      pageTitle="Payroll processing"
      pageDescription="Calculate, review, adjust, and submit payroll runs for approval."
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

          {canProcess && (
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

          <Card className="space-y-3">
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
              <h2 className="text-base font-semibold text-navy">Payroll history</h2>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                aria-label="Filter payroll runs by status"
                className="h-9 rounded-lg border border-border-subtle bg-surface px-3 text-xs text-ink focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              >
                <option value="">All statuses</option>
                <option value="DRAFT">Draft</option>
                <option value="READY_FOR_REVIEW">Ready for review</option>
                <option value="SUBMITTED">Submitted</option>
                <option value="APPROVED">Approved</option>
                <option value="REJECTED">Rejected</option>
                <option value="PAID">Paid</option>
                <option value="CANCELLED">Cancelled</option>
              </select>
            </div>

            {runs.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted">
                No payroll runs match this filter yet.
              </p>
            ) : (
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
                          <Button variant="ghost" size="sm" onClick={() => loadRunDetail(run.id)}>
                            View
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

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

              {activeRun.status === 'SUBMITTED' && (
                <Alert variant="info" title="Submitted for approval">
                  This payroll run is locked for editing while awaiting managerial approval.
                </Alert>
              )}

              {activeRun.status === 'CANCELLED' && (
                <Alert variant="error" title="Payroll run cancelled">
                  {activeRun.cancellationReason ?? 'This payroll run was cancelled.'}
                </Alert>
              )}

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
                <div className="flex flex-col justify-between gap-3 border-b border-border-subtle px-6 py-4 sm:flex-row sm:items-center">
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-base font-semibold text-navy">
                        {activeRun.payrollPeriod.name} — Employee breakdowns
                      </h2>
                      <Badge variant={statusBadgeVariant(activeRun.status)}>
                        {PAYROLL_STATUS_LABELS[activeRun.status]}
                      </Badge>
                    </div>
                    <p className="text-xs text-muted">
                      Calculated using {activeRun.statutoryRule.name} (v
                      {activeRun.statutoryRule.version})
                    </p>
                  </div>

                  {canProcess && isEditableRun && (
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setCancelDialogOpen(true)}
                      >
                        <Ban className="h-4 w-4" aria-hidden="true" />
                        Cancel run
                      </Button>
                      <Button
                        size="sm"
                        disabled={activeRun.employeeCount === 0 || hasBlockingIssues}
                        onClick={() => setSubmitDialogOpen(true)}
                      >
                        <Send className="h-4 w-4" aria-hidden="true" />
                        Submit payroll
                      </Button>
                    </div>
                  )}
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
                          <th className="px-4 py-3 text-right">Actions</th>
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
                                  <div className="inline-flex items-center gap-3">
                                    {canProcess && isEditableRun && (
                                      <button
                                        type="button"
                                        onClick={() => openAdjustDialog(item)}
                                        className="inline-flex items-center gap-1 text-xs font-medium text-ink hover:text-primary"
                                      >
                                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                                        Adjust
                                      </button>
                                    )}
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
                                  </div>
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
                                    {item.adjustmentNote && (
                                      <p className="mt-3 text-xs text-muted">
                                        Adjustment note: <strong>{item.adjustmentNote}</strong>
                                      </p>
                                    )}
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

          {/* Submit Confirmation Dialog */}
          <Dialog
            open={submitDialogOpen}
            onClose={() => setSubmitDialogOpen(false)}
            title="Submit payroll for approval?"
            description="Once submitted, this payroll run will be locked for ordinary editing until approved or rejected by an authorised manager."
          >
            {activeRun && (
              <div className="space-y-4">
                <dl className="space-y-2 rounded-lg border border-border-subtle bg-slate-50 p-4 text-sm">
                  <div className="flex justify-between">
                    <dt className="text-muted">Payroll period</dt>
                    <dd className="font-medium text-navy">{activeRun.payrollPeriod.name}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-muted">Employees included</dt>
                    <dd className="font-medium tabular-nums text-navy">
                      {activeRun.employeeCount}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-muted">Total gross</dt>
                    <dd className="font-medium tabular-nums text-navy">
                      {formatCurrency(activeRun.totalGross)}
                    </dd>
                  </div>
                  <div className="flex justify-between border-t border-border-subtle pt-2">
                    <dt className="font-medium text-ink">Total net pay</dt>
                    <dd className="font-semibold tabular-nums text-success">
                      {formatCurrency(activeRun.totalNet)}
                    </dd>
                  </div>
                </dl>
                <div className="flex justify-end gap-2">
                  <Button variant="outline" onClick={() => setSubmitDialogOpen(false)}>
                    Cancel
                  </Button>
                  <Button isLoading={submitting} onClick={handleConfirmSubmit}>
                    Confirm submission
                  </Button>
                </div>
              </div>
            )}
          </Dialog>

          {/* Cancel Confirmation Dialog */}
          <Dialog
            open={cancelDialogOpen}
            onClose={() => setCancelDialogOpen(false)}
            title="Cancel payroll run?"
            description="This run will be marked as cancelled in payroll history."
          >
            <div className="space-y-4">
              <Input
                label="Reason (optional)"
                placeholder="e.g. Created for the wrong period"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
              />
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => setCancelDialogOpen(false)}>
                  Keep run
                </Button>
                <Button variant="danger" isLoading={submitting} onClick={handleConfirmCancel}>
                  Cancel payroll run
                </Button>
              </div>
            </div>
          </Dialog>

          {/* Pre-submission Adjustment Dialog */}
          <Dialog
            open={Boolean(adjustTarget)}
            onClose={() => setAdjustTarget(null)}
            title={
              adjustTarget
                ? `Adjust payroll: ${adjustTarget.employee.firstName} ${adjustTarget.employee.lastName}`
                : 'Adjust payroll item'
            }
            description="Apply one-time approved overtime/bonus or absence deductions before submitting. Tax and totals recalculate on the server."
          >
            <form onSubmit={handleSaveAdjustment} className="space-y-4">
              <Input
                label="One-time bonus / overtime adjustment"
                type="number"
                step="0.01"
                min="0"
                value={adjustBonus}
                onChange={(e) => setAdjustBonus(e.target.value)}
              />
              <Input
                label="One-time deduction / absence adjustment"
                type="number"
                step="0.01"
                min="0"
                value={adjustDeduction}
                onChange={(e) => setAdjustDeduction(e.target.value)}
              />
              <Input
                label="Reason / note"
                placeholder="e.g. Approved December overtime"
                value={adjustNote}
                onChange={(e) => setAdjustNote(e.target.value)}
              />
              <div className="flex justify-end gap-2 pt-2">
                <Button variant="outline" onClick={() => setAdjustTarget(null)}>
                  Cancel
                </Button>
                <Button type="submit" isLoading={submitting}>
                  Save & recalculate
                </Button>
              </div>
            </form>
          </Dialog>
        </div>
      )}
    </AppShell>
  );
}
