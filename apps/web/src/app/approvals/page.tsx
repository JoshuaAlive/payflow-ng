'use client';

import { CheckCircle2, History, ShieldAlert, XCircle } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { AppShell } from '@/components/layout/app-shell';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { ApiError, apiRequest } from '@/lib/api';
import { formatCurrency, formatDate } from '@/lib/format';
import { AuthUser } from '@/types/auth';
import { PAYROLL_STATUS_LABELS, PayrollRun } from '@/types/payroll';

export default function ApprovalsPage() {
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [pendingRuns, setPendingRuns] = useState<PayrollRun[]>([]);
  const [allRuns, setAllRuns] = useState<PayrollRun[]>([]);
  const [selectedRun, setSelectedRun] = useState<PayrollRun | null>(null);
  const [loading, setLoading] = useState(true);
  const [processing, setProcessing] = useState(false);
  const [pageError, setPageError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null,
  );

  // Dialog states
  const [approveOpen, setApproveOpen] = useState(false);
  const [approveComment, setApproveComment] = useState('');
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [rejectError, setRejectError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    const [pending, runs] = await Promise.all([
      apiRequest<PayrollRun[]>('/payroll/approvals/pending'),
      apiRequest<PayrollRun[]>('/payroll/runs'),
    ]);
    setPendingRuns(pending);
    setAllRuns(runs);
    return pending;
  }, []);

  const loadRunDetail = useCallback(async (runId: string) => {
    const detail = await apiRequest<PayrollRun>(`/payroll/runs/${runId}`);
    setSelectedRun(detail);
  }, []);

  useEffect(() => {
    let active = true;

    async function init() {
      try {
        const me = await apiRequest<{ user: AuthUser }>('/auth/me');
        if (!active) return;
        setUser(me.user);

        if (
          me.user.role !== 'ORGANISATION_OWNER' &&
          me.user.role !== 'COMPANY_ADMIN' &&
          me.user.role !== 'MANAGER_APPROVER'
        ) {
          setPageError('You do not have permission to review or approve payroll.');
          return;
        }

        const pending = await loadData();
        if (!active) return;
        if (pending[0]) {
          await loadRunDetail(pending[0].id);
        }
      } catch (err) {
        if (!active) return;
        if (err instanceof ApiError && err.status === 401) {
          router.replace('/login');
          return;
        }
        setPageError(err instanceof ApiError ? err.message : 'Unable to load approvals.');
      } finally {
        if (active) setLoading(false);
      }
    }

    init();
    return () => {
      active = false;
    };
  }, [router, loadData, loadRunDetail]);

  async function handleConfirmApprove() {
    if (!selectedRun) return;
    setProcessing(true);
    setFeedback(null);
    try {
      const updated = await apiRequest<PayrollRun>(`/payroll/runs/${selectedRun.id}/approve`, {
        method: 'POST',
        body: { comment: approveComment.trim() || undefined },
      });
      setSelectedRun(updated);
      await loadData();
      setApproveOpen(false);
      setApproveComment('');
      setFeedback({
        type: 'success',
        message: `Payroll for ${updated.payrollPeriod.name} approved and locked for payment.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to approve payroll.',
      });
    } finally {
      setProcessing(false);
    }
  }

  async function handleConfirmReject() {
    if (!selectedRun) return;
    if (rejectReason.trim().length < 5) {
      setRejectError('Please enter a clear rejection reason (at least 5 characters).');
      return;
    }

    setRejectError(null);
    setProcessing(true);
    setFeedback(null);
    try {
      const updated = await apiRequest<PayrollRun>(`/payroll/runs/${selectedRun.id}/reject`, {
        method: 'POST',
        body: { reason: rejectReason.trim() },
      });
      setSelectedRun(updated);
      await loadData();
      setRejectOpen(false);
      setRejectReason('');
      setFeedback({
        type: 'success',
        message: `Payroll for ${updated.payrollPeriod.name} rejected and returned for correction.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to reject payroll.',
      });
    } finally {
      setProcessing(false);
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

  const isSelfPrepared = Boolean(selectedRun && selectedRun.preparedById === user.id);
  const canDecide = Boolean(selectedRun && selectedRun.status === 'SUBMITTED' && !isSelfPrepared);
  const reviewedRuns = allRuns.filter(
    (r) => r.status === 'APPROVED' || r.status === 'REJECTED' || r.status === 'PAID',
  );

  return (
    <AppShell
      user={user}
      pageTitle="Payroll approvals"
      pageDescription="Review submitted payroll runs, verify breakdowns, and approve or reject with full audit history."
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

          {/* Pending Queue */}
          <Card className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-navy">Pending approvals</h2>
              <Badge variant={pendingRuns.length > 0 ? 'warning' : 'neutral'}>
                {pendingRuns.length} pending
              </Badge>
            </div>

            {pendingRuns.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted">
                No payroll runs are currently awaiting approval.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border-subtle bg-slate-50 text-xs font-medium uppercase tracking-wide text-muted">
                    <tr>
                      <th className="px-4 py-2.5">Period</th>
                      <th className="px-4 py-2.5">Prepared by</th>
                      <th className="px-4 py-2.5">Employees</th>
                      <th className="px-4 py-2.5 text-right">Total net</th>
                      <th className="px-4 py-2.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle">
                    {pendingRuns.map((run) => (
                      <tr
                        key={run.id}
                        className={selectedRun?.id === run.id ? 'bg-primary-tint/50' : ''}
                      >
                        <td className="px-4 py-3 font-medium text-ink">{run.payrollPeriod.name}</td>
                        <td className="px-4 py-3 text-muted">
                          {run.preparedBy.firstName} {run.preparedBy.lastName}
                        </td>
                        <td className="px-4 py-3 tabular-nums text-ink">{run.employeeCount}</td>
                        <td className="px-4 py-3 text-right font-semibold tabular-nums text-navy">
                          {formatCurrency(run.totalNet)}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <Button variant="outline" size="sm" onClick={() => loadRunDetail(run.id)}>
                            Review
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          {/* Selected Run Review Panel */}
          {selectedRun && (
            <div className="space-y-4">
              {selectedRun.status === 'SUBMITTED' && isSelfPrepared && (
                <Alert variant="warning" title="Separation of duties enforced">
                  <span className="inline-flex items-center gap-1.5">
                    <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
                    You prepared this payroll run, so another authorised approver must approve or
                    reject it.
                  </span>
                </Alert>
              )}

              {selectedRun.status === 'APPROVED' && (
                <Alert variant="success" title="Payroll approved and locked">
                  Approved by {selectedRun.approvedBy?.firstName}{' '}
                  {selectedRun.approvedBy?.lastName}
                  {selectedRun.approvedAt ? ` on ${formatDate(selectedRun.approvedAt)}` : ''}. This
                  run cannot be edited through ordinary operations.
                </Alert>
              )}

              {selectedRun.status === 'REJECTED' && (
                <Alert variant="error" title="Payroll rejected">
                  {selectedRun.rejectionReason ?? 'Returned to payroll officer for correction.'}
                </Alert>
              )}

              <Card className="space-y-4">
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-base font-semibold text-navy">
                        {selectedRun.payrollPeriod.name} — Summary
                      </h2>
                      <Badge
                        variant={
                          selectedRun.status === 'APPROVED' || selectedRun.status === 'PAID'
                            ? 'success'
                            : selectedRun.status === 'REJECTED'
                              ? 'danger'
                              : 'info'
                        }
                      >
                        {PAYROLL_STATUS_LABELS[selectedRun.status]}
                      </Badge>
                    </div>
                    <p className="text-xs text-muted">
                      Prepared by {selectedRun.preparedBy.firstName}{' '}
                      {selectedRun.preparedBy.lastName} · Rule {selectedRun.statutoryRule.name} (v
                      {selectedRun.statutoryRule.version})
                    </p>
                  </div>

                  {selectedRun.status === 'SUBMITTED' && (
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={!canDecide}
                        onClick={() => setRejectOpen(true)}
                      >
                        <XCircle className="h-4 w-4 text-danger" aria-hidden="true" />
                        Reject
                      </Button>
                      <Button
                        size="sm"
                        disabled={!canDecide}
                        onClick={() => setApproveOpen(true)}
                      >
                        <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                        Approve payroll
                      </Button>
                    </div>
                  )}
                </div>

                <div className="grid gap-4 border-t border-border-subtle pt-4 sm:grid-cols-4">
                  <div>
                    <p className="text-xs text-muted">Employees</p>
                    <p className="text-lg font-semibold tabular-nums text-navy">
                      {selectedRun.employeeCount}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-muted">Total gross</p>
                    <p className="text-lg font-semibold tabular-nums text-navy">
                      {formatCurrency(selectedRun.totalGross)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-muted">Total deductions</p>
                    <p className="text-lg font-semibold tabular-nums text-danger">
                      {formatCurrency(selectedRun.totalDeductions)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-muted">Total net pay</p>
                    <p className="text-lg font-semibold tabular-nums text-success">
                      {formatCurrency(selectedRun.totalNet)}
                    </p>
                  </div>
                </div>

                {selectedRun.items && selectedRun.items.length > 0 && (
                  <div className="overflow-x-auto border-t border-border-subtle pt-4">
                    <table className="w-full text-left text-sm">
                      <thead className="border-b border-border-subtle bg-slate-50 text-xs font-medium uppercase tracking-wide text-muted">
                        <tr>
                          <th className="px-4 py-2.5">Employee</th>
                          <th className="px-4 py-2.5 text-right">Gross</th>
                          <th className="px-4 py-2.5 text-right">PAYE</th>
                          <th className="px-4 py-2.5 text-right">Pension</th>
                          <th className="px-4 py-2.5 text-right">Net pay</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border-subtle">
                        {selectedRun.items.map((item) => (
                          <tr key={item.id}>
                            <td className="px-4 py-2.5">
                              <p className="font-medium text-ink">
                                {item.employee.firstName} {item.employee.lastName}
                              </p>
                              <p className="text-xs text-muted">{item.employee.employeeNumber}</p>
                            </td>
                            <td className="px-4 py-2.5 text-right tabular-nums text-ink">
                              {formatCurrency(item.grossSalary)}
                            </td>
                            <td className="px-4 py-2.5 text-right tabular-nums text-danger">
                              {formatCurrency(item.payeTax)}
                            </td>
                            <td className="px-4 py-2.5 text-right tabular-nums text-muted">
                              {formatCurrency(item.employeePension)}
                            </td>
                            <td className="px-4 py-2.5 text-right font-semibold tabular-nums text-navy">
                              {formatCurrency(item.netSalary)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {selectedRun.approvals && selectedRun.approvals.length > 0 && (
                  <div className="border-t border-border-subtle pt-4">
                    <h3 className="flex items-center gap-1.5 text-sm font-semibold text-navy">
                      <History className="h-4 w-4 text-primary" aria-hidden="true" />
                      Approval history
                    </h3>
                    <ul className="mt-2 space-y-2 text-sm">
                      {selectedRun.approvals.map((entry) => (
                        <li
                          key={entry.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border-subtle bg-slate-50 px-3 py-2"
                        >
                          <div>
                            <Badge variant={entry.decision === 'APPROVED' ? 'success' : 'danger'}>
                              {entry.decision}
                            </Badge>{' '}
                            <span className="ml-2 font-medium text-ink">
                              {entry.reviewer.firstName} {entry.reviewer.lastName}
                            </span>
                            {entry.comment && (
                              <span className="ml-2 text-xs text-muted">— {entry.comment}</span>
                            )}
                          </div>
                          <span className="text-xs tabular-nums text-muted">
                            {formatDate(entry.decidedAt)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </Card>
            </div>
          )}

          {/* Reviewed Runs History */}
          {reviewedRuns.length > 0 && (
            <Card className="space-y-3">
              <h2 className="text-base font-semibold text-navy">Approval history</h2>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border-subtle bg-slate-50 text-xs font-medium uppercase tracking-wide text-muted">
                    <tr>
                      <th className="px-4 py-2.5">Period</th>
                      <th className="px-4 py-2.5">Total net</th>
                      <th className="px-4 py-2.5">Status</th>
                      <th className="px-4 py-2.5 text-right">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle">
                    {reviewedRuns.map((run) => (
                      <tr key={run.id}>
                        <td className="px-4 py-2.5 font-medium text-ink">
                          {run.payrollPeriod.name}
                        </td>
                        <td className="px-4 py-2.5 tabular-nums text-navy">
                          {formatCurrency(run.totalNet)}
                        </td>
                        <td className="px-4 py-2.5">
                          <Badge variant={run.status === 'REJECTED' ? 'danger' : 'success'}>
                            {PAYROLL_STATUS_LABELS[run.status]}
                          </Badge>
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <Button variant="ghost" size="sm" onClick={() => loadRunDetail(run.id)}>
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

          {/* Approve Confirmation Dialog */}
          <Dialog
            open={approveOpen}
            onClose={() => setApproveOpen(false)}
            title="Approve payroll run?"
            description="Approving locks this payroll run against ordinary editing and authorises it for salary payment."
          >
            {selectedRun && (
              <div className="space-y-4">
                <dl className="space-y-2 rounded-lg border border-border-subtle bg-slate-50 p-4 text-sm">
                  <div className="flex justify-between">
                    <dt className="text-muted">Period</dt>
                    <dd className="font-medium text-navy">{selectedRun.payrollPeriod.name}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-muted">Employees</dt>
                    <dd className="font-medium tabular-nums text-navy">
                      {selectedRun.employeeCount}
                    </dd>
                  </div>
                  <div className="flex justify-between border-t border-border-subtle pt-2">
                    <dt className="font-medium text-ink">Total net pay</dt>
                    <dd className="font-semibold tabular-nums text-success">
                      {formatCurrency(selectedRun.totalNet)}
                    </dd>
                  </div>
                </dl>
                <Input
                  label="Approval note (optional)"
                  placeholder="Reviewed and approved for payout."
                  value={approveComment}
                  onChange={(e) => setApproveComment(e.target.value)}
                />
                <div className="flex justify-end gap-2">
                  <Button variant="outline" onClick={() => setApproveOpen(false)}>
                    Cancel
                  </Button>
                  <Button isLoading={processing} onClick={handleConfirmApprove}>
                    Confirm approval
                  </Button>
                </div>
              </div>
            )}
          </Dialog>

          {/* Reject Confirmation Dialog */}
          <Dialog
            open={rejectOpen}
            onClose={() => {
              setRejectOpen(false);
              setRejectError(null);
            }}
            title="Reject payroll run?"
            description="Provide a clear reason so the payroll officer can correct and resubmit."
          >
            <div className="space-y-4">
              <Input
                label="Rejection reason (required)"
                placeholder="e.g. Overtime allowance missing for Engineering team"
                value={rejectReason}
                error={rejectError ?? undefined}
                onChange={(e) => {
                  setRejectReason(e.target.value);
                  if (rejectError) setRejectError(null);
                }}
              />
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => setRejectOpen(false)}>
                  Cancel
                </Button>
                <Button variant="danger" isLoading={processing} onClick={handleConfirmReject}>
                  Confirm rejection
                </Button>
              </div>
            </div>
          </Dialog>
        </div>
      )}
    </AppShell>
  );
}
