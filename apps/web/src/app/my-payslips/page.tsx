'use client';

import { Download, Eye, FileText, Landmark, UserCircle2, Wallet } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { AppShell } from '@/components/layout/app-shell';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { API_BASE_URL, ApiError, apiRequest } from '@/lib/api';
import { formatCurrency, formatDate } from '@/lib/format';
import { AuthUser } from '@/types/auth';

interface MyProfile {
  id: string;
  employeeNumber: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string | null;
  employmentType: string;
  employmentStatus: string;
  employmentDate: string;
  department: string | null;
  position: string | null;
  primaryBankAccount: {
    bankName: string;
    bankCode: string;
    accountName: string;
    maskedAccountNumber: string;
    verificationStatus: string;
  } | null;
}

interface MySalary {
  id: string;
  basicSalary: number;
  effectiveFrom: string;
  components: Array<{
    id: string;
    name: string;
    category: 'EARNING' | 'DEDUCTION';
    amount: number;
  }>;
}

interface MyPayslip {
  id: string;
  periodName: string;
  payDate: string;
  currency: string;
  basicSalary: number;
  totalAllowances: number;
  grossSalary: number;
  payeTax: number;
  employeePension: number;
  otherDeductions: number;
  totalDeductions: number;
  netSalary: number;
  earningsBreakdown: Array<{ name: string; amount: number }>;
  deductionsBreakdown: Array<{ name: string; amount: number }>;
  paymentStatus: string;
  paymentReference: string | null;
  paidAt: string | null;
}

interface MyPayment {
  id: string;
  periodName: string;
  payDate: string;
  amount: number;
  paymentReference: string;
  status: string;
  paidAt: string | null;
  bankName: string;
  maskedAccountNumber: string;
}

export default function MyPayslipsPage() {
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [profile, setProfile] = useState<MyProfile | null>(null);
  const [salary, setSalary] = useState<MySalary | null>(null);
  const [payslips, setPayslips] = useState<MyPayslip[]>([]);
  const [payments, setPayments] = useState<MyPayment[]>([]);
  const [previewSlip, setPreviewSlip] = useState<MyPayslip | null>(null);
  const [loading, setLoading] = useState(true);
  const [pageError, setPageError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function load() {
      try {
        const me = await apiRequest<{ user: AuthUser }>('/auth/me');
        if (!active) return;
        setUser(me.user);

        const [prof, sal, slips, payHistory] = await Promise.all([
          apiRequest<MyProfile>('/payslips/my/profile'),
          apiRequest<MySalary | null>('/payslips/my/salary'),
          apiRequest<MyPayslip[]>('/payslips/my'),
          apiRequest<MyPayment[]>('/payslips/my/payments'),
        ]);

        if (!active) return;
        setProfile(prof);
        setSalary(sal);
        setPayslips(slips);
        setPayments(payHistory);
      } catch (err) {
        if (!active) return;
        if (err instanceof ApiError && err.status === 401) {
          router.replace('/login');
          return;
        }
        setPageError(
          err instanceof ApiError
            ? err.message
            : 'No employee profile is linked to your account yet.',
        );
      } finally {
        if (active) setLoading(false);
      }
    }

    load();
    return () => {
      active = false;
    };
  }, [router]);

  function handleDownloadPdf(payslipId: string) {
    window.open(`${API_BASE_URL}/payslips/my/${payslipId}/pdf`, '_blank', 'noopener,noreferrer');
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
      pageTitle="My payslips & salary"
      pageDescription="View your profile, current salary breakdown, downloadable PDF payslips, and payment history."
    >
      {pageError || !profile ? (
        <Alert variant="info" title="Self-service unavailable">
          {pageError ?? 'No employee profile is linked to your account.'}
        </Alert>
      ) : (
        <div className="space-y-6">
          {/* Profile & Salary summary */}
          <div className="grid gap-4 lg:grid-cols-2">
            <Card className="space-y-3">
              <div className="flex items-center gap-2 text-navy">
                <UserCircle2 className="h-5 w-5 text-primary" aria-hidden="true" />
                <h2 className="text-base font-semibold">My profile</h2>
              </div>
              <dl className="grid gap-2 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-xs text-muted">Full name</dt>
                  <dd className="font-medium text-ink">
                    {profile.firstName} {profile.lastName}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted">Employee ID</dt>
                  <dd className="font-medium tabular-nums text-ink">{profile.employeeNumber}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted">Department</dt>
                  <dd className="font-medium text-ink">{profile.department ?? 'Unassigned'}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted">Position</dt>
                  <dd className="font-medium text-ink">{profile.position ?? 'Unassigned'}</dd>
                </div>
              </dl>
              {profile.primaryBankAccount && (
                <div className="flex items-center gap-2 border-t border-border-subtle pt-3 text-xs text-muted">
                  <Landmark className="h-4 w-4 text-primary" aria-hidden="true" />
                  <span>
                    {profile.primaryBankAccount.bankName} ·{' '}
                    <strong className="tabular-nums text-ink">
                      {profile.primaryBankAccount.maskedAccountNumber}
                    </strong>
                  </span>
                </div>
              )}
            </Card>

            <Card className="space-y-3">
              <div className="flex items-center gap-2 text-navy">
                <Wallet className="h-5 w-5 text-primary" aria-hidden="true" />
                <h2 className="text-base font-semibold">Current salary structure</h2>
              </div>
              {!salary ? (
                <p className="text-sm text-muted">No active salary structure assigned yet.</p>
              ) : (
                <div className="space-y-2 text-sm">
                  <div className="flex justify-between">
                    <span className="text-muted">Basic salary (monthly)</span>
                    <span className="font-semibold tabular-nums text-navy">
                      {formatCurrency(salary.basicSalary)}
                    </span>
                  </div>
                  {salary.components.map((c) => (
                    <div key={c.id} className="flex justify-between">
                      <span className="text-muted">{c.name}</span>
                      <span
                        className={`font-medium tabular-nums ${
                          c.category === 'EARNING' ? 'text-success' : 'text-danger'
                        }`}
                      >
                        {c.category === 'EARNING' ? '+' : '-'}
                        {formatCurrency(c.amount)}
                      </span>
                    </div>
                  ))}
                  <p className="border-t border-border-subtle pt-2 text-xs text-muted">
                    Effective from {formatDate(salary.effectiveFrom)}
                  </p>
                </div>
              )}
            </Card>
          </div>

          {/* Payslips */}
          <Card className="overflow-hidden p-0">
            <div className="flex items-center gap-2 border-b border-border-subtle px-6 py-4">
              <FileText className="h-5 w-5 text-primary" aria-hidden="true" />
              <h2 className="text-base font-semibold text-navy">My payslips</h2>
            </div>

            {payslips.length === 0 ? (
              <p className="px-6 py-8 text-center text-sm text-muted">
                No approved payslips are available yet.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border-subtle bg-slate-50 text-xs font-medium uppercase tracking-wide text-muted">
                    <tr>
                      <th className="px-6 py-3">Period</th>
                      <th className="px-6 py-3 text-right">Gross</th>
                      <th className="px-6 py-3 text-right">Deductions</th>
                      <th className="px-6 py-3 text-right">Net pay</th>
                      <th className="px-6 py-3">Payment status</th>
                      <th className="px-6 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle">
                    {payslips.map((slip) => (
                      <tr key={slip.id}>
                        <td className="px-6 py-3.5">
                          <p className="font-medium text-ink">{slip.periodName}</p>
                          <p className="text-xs text-muted">Pay date: {formatDate(slip.payDate)}</p>
                        </td>
                        <td className="px-6 py-3.5 text-right tabular-nums text-ink">
                          {formatCurrency(slip.grossSalary, slip.currency)}
                        </td>
                        <td className="px-6 py-3.5 text-right tabular-nums text-danger">
                          -{formatCurrency(slip.totalDeductions, slip.currency)}
                        </td>
                        <td className="px-6 py-3.5 text-right font-semibold tabular-nums text-navy">
                          {formatCurrency(slip.netSalary, slip.currency)}
                        </td>
                        <td className="px-6 py-3.5">
                          <Badge
                            variant={
                              slip.paymentStatus === 'SUCCESSFUL'
                                ? 'success'
                                : slip.paymentStatus === 'FAILED'
                                  ? 'danger'
                                  : 'warning'
                            }
                          >
                            {slip.paymentStatus}
                          </Badge>
                        </td>
                        <td className="px-6 py-3.5 text-right">
                          <div className="inline-flex items-center gap-2">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => setPreviewSlip(slip)}
                            >
                              <Eye className="h-4 w-4" aria-hidden="true" />
                              View
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handleDownloadPdf(slip.id)}
                            >
                              <Download className="h-4 w-4" aria-hidden="true" />
                              PDF
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          {/* Payment history */}
          <Card className="overflow-hidden p-0">
            <div className="border-b border-border-subtle px-6 py-4">
              <h2 className="text-base font-semibold text-navy">Payment history</h2>
            </div>
            {payments.length === 0 ? (
              <p className="px-6 py-8 text-center text-sm text-muted">
                No salary payment records yet.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border-subtle bg-slate-50 text-xs font-medium uppercase tracking-wide text-muted">
                    <tr>
                      <th className="px-6 py-3">Period</th>
                      <th className="px-6 py-3">Bank account</th>
                      <th className="px-6 py-3">Reference</th>
                      <th className="px-6 py-3 text-right">Amount</th>
                      <th className="px-6 py-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle">
                    {payments.map((pay) => (
                      <tr key={pay.id}>
                        <td className="px-6 py-3.5 font-medium text-ink">{pay.periodName}</td>
                        <td className="px-6 py-3.5 tabular-nums text-muted">
                          {pay.bankName} · {pay.maskedAccountNumber}
                        </td>
                        <td className="px-6 py-3.5 font-mono text-xs text-muted">
                          {pay.paymentReference}
                        </td>
                        <td className="px-6 py-3.5 text-right font-medium tabular-nums text-navy">
                          {formatCurrency(pay.amount)}
                        </td>
                        <td className="px-6 py-3.5">
                          <Badge
                            variant={
                              pay.status === 'SUCCESSFUL'
                                ? 'success'
                                : pay.status === 'FAILED'
                                  ? 'danger'
                                  : 'warning'
                            }
                          >
                            {pay.status}
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          {/* Payslip breakdown preview dialog */}
          <Dialog
            open={Boolean(previewSlip)}
            onClose={() => setPreviewSlip(null)}
            title={previewSlip ? `Payslip — ${previewSlip.periodName}` : 'Payslip'}
            description={
              previewSlip ? `Pay date: ${formatDate(previewSlip.payDate)}` : undefined
            }
          >
            {previewSlip && (
              <div className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-muted">
                      Earnings
                    </p>
                    <ul className="mt-2 space-y-1 text-sm">
                      {previewSlip.earningsBreakdown.map((e, i) => (
                        <li key={i} className="flex justify-between tabular-nums">
                          <span>{e.name}</span>
                          <span className="font-medium text-success">
                            {formatCurrency(e.amount, previewSlip.currency)}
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
                      {previewSlip.deductionsBreakdown.map((d, i) => (
                        <li key={i} className="flex justify-between tabular-nums">
                          <span>{d.name}</span>
                          <span className="font-medium text-danger">
                            -{formatCurrency(d.amount, previewSlip.currency)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                <div className="flex items-center justify-between rounded-lg bg-primary-tint px-4 py-3">
                  <span className="font-semibold text-navy">Net Pay</span>
                  <span className="text-lg font-semibold tabular-nums text-primary">
                    {formatCurrency(previewSlip.netSalary, previewSlip.currency)}
                  </span>
                </div>

                <div className="flex justify-end gap-2">
                  <Button variant="outline" onClick={() => setPreviewSlip(null)}>
                    Close
                  </Button>
                  <Button onClick={() => handleDownloadPdf(previewSlip.id)}>
                    <Download className="h-4 w-4" aria-hidden="true" />
                    Download PDF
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
