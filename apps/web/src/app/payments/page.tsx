'use client';

import { RefreshCw, Scale, Send, ShieldAlert } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { AppShell } from '@/components/layout/app-shell';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { ApiError, apiRequest } from '@/lib/api';
import { formatCurrency, formatDate } from '@/lib/format';
import { AuthUser } from '@/types/auth';
import {
  BatchReconciliation,
  PAYMENT_STATUS_LABELS,
  PaymentBatch,
  PaymentStatus,
} from '@/types/payment';
import { PayrollRun } from '@/types/payroll';

function paymentBadgeVariant(status: PaymentStatus) {
  switch (status) {
    case 'SUCCESSFUL':
      return 'success' as const;
    case 'FAILED':
    case 'REVERSED':
      return 'danger' as const;
    case 'REQUIRES_INVESTIGATION':
      return 'warning' as const;
    default:
      return 'info' as const;
  }
}

export default function PaymentsPage() {
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [approvedRuns, setApprovedRuns] = useState<PayrollRun[]>([]);
  const [batches, setBatches] = useState<PaymentBatch[]>([]);
  const [activeBatch, setActiveBatch] = useState<PaymentBatch | null>(null);
  const [reconciliation, setReconciliation] = useState<BatchReconciliation | null>(null);
  const [loading, setLoading] = useState(true);
  const [processing, setProcessing] = useState(false);
  const [pageError, setPageError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null,
  );
  const [confirmRun, setConfirmRun] = useState<PayrollRun | null>(null);

  const loadData = useCallback(async () => {
    const [runs, batchList] = await Promise.all([
      apiRequest<PayrollRun[]>('/payroll/runs?status=APPROVED'),
      apiRequest<PaymentBatch[]>('/payments/batches'),
    ]);
    setApprovedRuns(runs);
    setBatches(batchList);
    return batchList;
  }, []);

  const loadBatchDetail = useCallback(async (batchId: string) => {
    const [detail, recon] = await Promise.all([
      apiRequest<PaymentBatch>(`/payments/batches/${batchId}`),
      apiRequest<BatchReconciliation>(`/payments/batches/${batchId}/reconcile`),
    ]);
    setActiveBatch(detail);
    setReconciliation(recon);
  }, []);

  useEffect(() => {
    let active = true;

    async function init() {
      try {
        const me = await apiRequest<{ user: AuthUser }>('/auth/me');
        if (!active) return;
        setUser(me.user);

        const batchList = await loadData();
        if (!active) return;
        if (batchList[0]) {
          await loadBatchDetail(batchList[0].id);
        }
      } catch (err) {
        if (!active) return;
        if (err instanceof ApiError && err.status === 401) {
          router.replace('/login');
          return;
        }
        setPageError(err instanceof ApiError ? err.message : 'Unable to load payments.');
      } finally {
        if (active) setLoading(false);
      }
    }

    init();
    return () => {
      active = false;
    };
  }, [router, loadData, loadBatchDetail]);

  async function handleConfirmInitiate() {
    if (!confirmRun) return;
    setProcessing(true);
    setFeedback(null);
    try {
      const batch = await apiRequest<PaymentBatch>('/payments/initiate', {
        method: 'POST',
        body: { payrollRunId: confirmRun.id, provider: 'SANDBOX' },
      });
      await loadData();
      await loadBatchDetail(batch.id);
      setConfirmRun(null);
      setFeedback({
        type: 'success',
        message: `Sandbox payment batch created for ${confirmRun.payrollPeriod.name}. Review individual transfer statuses below.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to initiate payment batch.',
      });
    } finally {
      setProcessing(false);
    }
  }

  async function handleRetryTransaction(txId: string) {
    setProcessing(true);
    setFeedback(null);
    try {
      const updated = await apiRequest<PaymentBatch>(`/payments/transactions/${txId}/retry`, {
        method: 'POST',
      });
      await loadData();
      await loadBatchDetail(updated.id);
      setFeedback({
        type: 'success',
        message: 'Retry submitted to provider. Check the updated status returned by the server.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to retry transfer.',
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

  const canPay =
    user.role === 'ORGANISATION_OWNER' ||
    user.role === 'COMPANY_ADMIN' ||
    user.role === 'PAYROLL_OFFICER';

  return (
    <AppShell
      user={user}
      pageTitle="Salary payments"
      pageDescription="Initiate approved payroll payouts, track individual transfers, and reconcile results."
    >
      {pageError ? (
        <Alert variant="error" title="Access restricted">
          {pageError}
        </Alert>
      ) : (
        <div className="space-y-6">
          <Alert variant="info" title="Sandbox payment mode">
            <span className="inline-flex items-center gap-1.5">
              <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
              No real money is transferred in sandbox mode. Final payment status is confirmed by
              the backend/provider, never by the UI alone.
            </span>
          </Alert>

          {feedback && (
            <Alert variant={feedback.type === 'success' ? 'success' : 'error'}>
              {feedback.message}
            </Alert>
          )}

          {/* Approved runs ready for payout */}
          {canPay && (
            <Card className="space-y-3">
              <h2 className="text-base font-semibold text-navy">Approved payroll ready to pay</h2>
              {approvedRuns.length === 0 ? (
                <p className="py-4 text-sm text-muted">
                  No approved payroll runs are currently awaiting payout.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-border-subtle bg-slate-50 text-xs font-medium uppercase tracking-wide text-muted">
                      <tr>
                        <th className="px-4 py-2.5">Period</th>
                        <th className="px-4 py-2.5">Employees</th>
                        <th className="px-4 py-2.5 text-right">Total net pay</th>
                        <th className="px-4 py-2.5 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-subtle">
                      {approvedRuns.map((run) => (
                        <tr key={run.id}>
                          <td className="px-4 py-3 font-medium text-ink">
                            {run.payrollPeriod.name}
                          </td>
                          <td className="px-4 py-3 tabular-nums text-ink">{run.employeeCount}</td>
                          <td className="px-4 py-3 text-right font-semibold tabular-nums text-navy">
                            {formatCurrency(run.totalNet)}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <Button size="sm" onClick={() => setConfirmRun(run)}>
                              <Send className="h-4 w-4" aria-hidden="true" />
                              Pay employees
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          )}

          {/* Payment batches */}
          <Card className="space-y-3">
            <h2 className="text-base font-semibold text-navy">Payment batches</h2>
            {batches.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted">No payment batches created yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border-subtle bg-slate-50 text-xs font-medium uppercase tracking-wide text-muted">
                    <tr>
                      <th className="px-4 py-2.5">Period</th>
                      <th className="px-4 py-2.5">Provider</th>
                      <th className="px-4 py-2.5">Employees</th>
                      <th className="px-4 py-2.5 text-right">Total amount</th>
                      <th className="px-4 py-2.5">Status</th>
                      <th className="px-4 py-2.5 text-right">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle">
                    {batches.map((batch) => (
                      <tr
                        key={batch.id}
                        className={activeBatch?.id === batch.id ? 'bg-primary-tint/50' : ''}
                      >
                        <td className="px-4 py-3 font-medium text-ink">
                          {batch.payrollRun.payrollPeriod.name}
                          <p className="text-xs text-muted">{formatDate(batch.createdAt)}</p>
                        </td>
                        <td className="px-4 py-3 text-xs text-muted">{batch.provider}</td>
                        <td className="px-4 py-3 tabular-nums text-ink">{batch.employeeCount}</td>
                        <td className="px-4 py-3 text-right font-medium tabular-nums text-navy">
                          {formatCurrency(batch.totalAmount)}
                        </td>
                        <td className="px-4 py-3">
                          <Badge
                            variant={
                              batch.status === 'PAID'
                                ? 'success'
                                : batch.status === 'FAILED'
                                  ? 'danger'
                                  : 'warning'
                            }
                          >
                            {batch.status}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => loadBatchDetail(batch.id)}
                          >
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

          {/* Batch Reconciliation & Individual Transfers */}
          {activeBatch && reconciliation && (
            <div className="space-y-4">
              <Card className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Scale className="h-5 w-5 text-primary" aria-hidden="true" />
                    <h2 className="text-base font-semibold text-navy">
                      Reconciliation — {activeBatch.payrollRun.payrollPeriod.name}
                    </h2>
                  </div>
                  <Badge variant={reconciliation.isReconciled ? 'success' : 'warning'}>
                    {reconciliation.isReconciled ? 'Reconciled' : 'Variance detected'}
                  </Badge>
                </div>

                <div className="grid gap-4 sm:grid-cols-4">
                  <div>
                    <p className="text-xs text-muted">Approved total</p>
                    <p className="text-lg font-semibold tabular-nums text-navy">
                      {formatCurrency(reconciliation.approvedTotal)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-muted">Successful total</p>
                    <p className="text-lg font-semibold tabular-nums text-success">
                      {formatCurrency(reconciliation.successfulTotal)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-muted">Failed / Pending</p>
                    <p className="text-lg font-semibold tabular-nums text-danger">
                      {formatCurrency(
                        reconciliation.failedTotal +
                          reconciliation.pendingTotal +
                          reconciliation.investigationTotal,
                      )}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-muted">Variance</p>
                    <p className="text-lg font-semibold tabular-nums text-ink">
                      {formatCurrency(reconciliation.variance)}
                    </p>
                  </div>
                </div>
              </Card>

              <Card className="overflow-hidden p-0">
                <div className="border-b border-border-subtle px-6 py-4">
                  <h2 className="text-base font-semibold text-navy">Individual transfers</h2>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-border-subtle bg-slate-50 text-xs font-medium uppercase tracking-wide text-muted">
                      <tr>
                        <th className="px-4 py-3">Employee</th>
                        <th className="px-4 py-3">Bank account</th>
                        <th className="px-4 py-3">Reference</th>
                        <th className="px-4 py-3 text-right">Amount</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-subtle">
                      {(activeBatch.transactions ?? []).map((tx) => (
                        <tr key={tx.id}>
                          <td className="px-4 py-3">
                            <p className="font-medium text-ink">
                              {tx.employee.firstName} {tx.employee.lastName}
                            </p>
                            <p className="text-xs text-muted">{tx.employee.employeeNumber}</p>
                          </td>
                          <td className="px-4 py-3 tabular-nums text-muted">
                            {tx.bankAccount.bankName} · {tx.bankAccount.maskedAccountNumber}
                          </td>
                          <td className="px-4 py-3 font-mono text-xs text-muted">
                            {tx.paymentReference}
                          </td>
                          <td className="px-4 py-3 text-right font-medium tabular-nums text-navy">
                            {formatCurrency(tx.amount)}
                          </td>
                          <td className="px-4 py-3">
                            <Badge variant={paymentBadgeVariant(tx.status)}>
                              {PAYMENT_STATUS_LABELS[tx.status]}
                            </Badge>
                            {tx.failureReason && (
                              <p className="mt-1 max-w-xs text-xs text-danger">
                                {tx.failureReason}
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right">
                            {canPay && tx.status === 'FAILED' && (
                              <Button
                                variant="outline"
                                size="sm"
                                isLoading={processing}
                                onClick={() => handleRetryTransaction(tx.id)}
                              >
                                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                                Retry
                              </Button>
                            )}
                            {tx.status === 'REQUIRES_INVESTIGATION' && (
                              <span className="text-xs text-warning">Investigate first</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            </div>
          )}

          {/* Confirm Payout Dialog */}
          <Dialog
            open={Boolean(confirmRun)}
            onClose={() => setConfirmRun(null)}
            title="Confirm salary payment initiation"
            description="Creates a sandbox payment batch with unique references and idempotency protection for every employee."
          >
            {confirmRun && (
              <div className="space-y-4">
                <dl className="space-y-2 rounded-lg border border-border-subtle bg-slate-50 p-4 text-sm">
                  <div className="flex justify-between">
                    <dt className="text-muted">Payroll period</dt>
                    <dd className="font-medium text-navy">{confirmRun.payrollPeriod.name}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-muted">Provider</dt>
                    <dd className="font-medium text-navy">SANDBOX</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-muted">Employees</dt>
                    <dd className="font-medium tabular-nums text-navy">
                      {confirmRun.employeeCount}
                    </dd>
                  </div>
                  <div className="flex justify-between border-t border-border-subtle pt-2">
                    <dt className="font-medium text-ink">Total payout</dt>
                    <dd className="font-semibold tabular-nums text-success">
                      {formatCurrency(confirmRun.totalNet)}
                    </dd>
                  </div>
                </dl>
                <div className="flex justify-end gap-2">
                  <Button variant="outline" onClick={() => setConfirmRun(null)}>
                    Cancel
                  </Button>
                  <Button isLoading={processing} onClick={handleConfirmInitiate}>
                    Initiate sandbox payout
                  </Button>
                </div>
              </div>
            )}
          </Dialog>
        </div>
      )}
    </AppShell>
  );
}
