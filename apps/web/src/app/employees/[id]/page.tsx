'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft, Eye, EyeOff, Landmark, MailPlus, ShieldAlert } from 'lucide-react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { AppShell } from '@/components/layout/app-shell';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { ApiError, apiRequest } from '@/lib/api';
import { AuthUser } from '@/types/auth';
import {
  Employee,
  EMPLOYMENT_STATUS_LABELS,
  EMPLOYMENT_TYPE_LABELS,
} from '@/types/employee';

const bankSchema = z.object({
  bankName: z.string().min(2, 'Enter bank name'),
  bankCode: z.string().min(3, 'Enter bank code').max(16),
  accountName: z.string().min(2, 'Enter account name'),
  accountNumber: z.string().regex(/^\d{10}$/, 'Account number must be exactly 10 digits'),
});

type BankForm = z.infer<typeof bankSchema>;

export default function EmployeeProfilePage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [employee, setEmployee] = useState<Employee | null>(null);
  const [revealedAccount, setRevealedAccount] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [pageError, setPageError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null,
  );
  const [bankDialogOpen, setBankDialogOpen] = useState(false);
  const [inviting, setInviting] = useState(false);

  const bankForm = useForm<BankForm>({ resolver: zodResolver(bankSchema) });

  const loadEmployee = useCallback(async () => {
    const data = await apiRequest<Employee>(`/employees/${params.id}`);
    setEmployee(data);
  }, [params.id]);

  useEffect(() => {
    let active = true;

    async function load() {
      try {
        const me = await apiRequest<{ user: AuthUser }>('/auth/me');
        if (!active) return;
        setUser(me.user);
        await loadEmployee();
      } catch (err) {
        if (!active) return;
        if (err instanceof ApiError && err.status === 401) {
          router.replace('/login');
          return;
        }
        setPageError(err instanceof ApiError ? err.message : 'Unable to load employee profile.');
      } finally {
        if (active) setLoading(false);
      }
    }

    load();
    return () => {
      active = false;
    };
  }, [router, loadEmployee]);

  async function onSaveBankAccount(values: BankForm) {
    setFeedback(null);
    try {
      await apiRequest(`/employees/${params.id}/bank-account`, {
        method: 'PUT',
        body: values,
      });
      await loadEmployee();
      setRevealedAccount(null);
      setBankDialogOpen(false);
      bankForm.reset();
      setFeedback({ type: 'success', message: 'Primary salary bank account saved securely.' });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to save bank details.',
      });
    }
  }

  async function handleToggleReveal() {
    if (revealedAccount) {
      setRevealedAccount(null);
      return;
    }
    setFeedback(null);
    try {
      const result = await apiRequest<{ accountNumber: string }>(
        `/employees/${params.id}/bank-account/reveal`,
      );
      setRevealedAccount(result.accountNumber);
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Not authorised to reveal account number.',
      });
    }
  }

  async function handleSendInvite() {
    setInviting(true);
    setFeedback(null);
    try {
      await apiRequest(`/employees/${params.id}/invite`, { method: 'POST' });
      setFeedback({ type: 'success', message: 'Employee account invitation sent.' });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to send invitation.',
      });
    } finally {
      setInviting(false);
    }
  }

  if (loading) {
    return (
      <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
        <div className="h-64 animate-pulse rounded-xl border border-border-subtle bg-surface" />
      </main>
    );
  }

  if (!user) return null;

  const canRevealBank =
    user.role === 'ORGANISATION_OWNER' ||
    user.role === 'COMPANY_ADMIN' ||
    user.role === 'PAYROLL_OFFICER';
  const canEditBank = canRevealBank || user.role === 'HR_OFFICER';
  const canInvite =
    user.role === 'ORGANISATION_OWNER' ||
    user.role === 'COMPANY_ADMIN' ||
    user.role === 'HR_OFFICER';

  return (
    <AppShell
      user={user}
      pageTitle={employee ? `${employee.firstName} ${employee.lastName}` : 'Employee profile'}
      pageDescription={
        employee
          ? `${employee.employeeNumber} · ${employee.department?.name ?? 'Unassigned department'}`
          : undefined
      }
      headerAction={
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/employees">
            <Button variant="outline" size="sm">
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Back
            </Button>
          </Link>
          {employee && canInvite && (
            <Button size="sm" isLoading={inviting} onClick={handleSendInvite}>
              <MailPlus className="h-4 w-4" aria-hidden="true" />
              Send account invite
            </Button>
          )}
        </div>
      }
    >
      {pageError || !employee ? (
        <Alert variant="error" title="Profile unavailable">
          {pageError ?? 'Employee not found.'}
        </Alert>
      ) : (
        <div className="space-y-6">
          {feedback && (
            <Alert variant={feedback.type === 'success' ? 'success' : 'error'}>
              {feedback.message}
            </Alert>
          )}

          <div className="grid gap-4 lg:grid-cols-2">
            <Card className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-navy">Employment details</h2>
                <Badge
                  variant={
                    employee.employmentStatus === 'ACTIVE'
                      ? 'success'
                      : employee.employmentStatus === 'TERMINATED'
                        ? 'danger'
                        : 'warning'
                  }
                >
                  {EMPLOYMENT_STATUS_LABELS[employee.employmentStatus]}
                </Badge>
              </div>
              <dl className="grid gap-3 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-xs text-muted">Email</dt>
                  <dd className="mt-0.5 font-medium text-ink">{employee.email}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted">Phone</dt>
                  <dd className="mt-0.5 font-medium text-ink">{employee.phone ?? '—'}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted">Department</dt>
                  <dd className="mt-0.5 font-medium text-ink">
                    {employee.department?.name ?? 'Unassigned'}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted">Position</dt>
                  <dd className="mt-0.5 font-medium text-ink">
                    {employee.position?.title ?? 'Unassigned'}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted">Employment type</dt>
                  <dd className="mt-0.5 font-medium text-ink">
                    {EMPLOYMENT_TYPE_LABELS[employee.employmentType]}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted">Employment date</dt>
                  <dd className="mt-0.5 font-medium tabular-nums text-ink">
                    {new Date(employee.employmentDate).toISOString().slice(0, 10)}
                  </dd>
                </div>
              </dl>
            </Card>

            <Card className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Landmark className="h-5 w-5 text-primary" aria-hidden="true" />
                  <h2 className="text-base font-semibold text-navy">Primary salary bank account</h2>
                </div>
                {canEditBank && (
                  <Button variant="outline" size="sm" onClick={() => setBankDialogOpen(true)}>
                    {employee.primaryBankAccount ? 'Update' : 'Add account'}
                  </Button>
                )}
              </div>

              {employee.primaryBankAccount ? (
                <div className="space-y-3 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-muted">Bank</span>
                    <span className="font-medium text-ink">
                      {employee.primaryBankAccount.bankName} ({employee.primaryBankAccount.bankCode}
                      )
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted">Account name</span>
                    <span className="font-medium text-ink">
                      {employee.primaryBankAccount.accountName}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted">Account number</span>
                    <div className="flex items-center gap-2">
                      <span className="font-medium tabular-nums text-ink">
                        {revealedAccount ?? employee.primaryBankAccount.maskedAccountNumber}
                      </span>
                      {canRevealBank && (
                        <button
                          type="button"
                          onClick={handleToggleReveal}
                          aria-label={
                            revealedAccount ? 'Mask account number' : 'Reveal account number'
                          }
                          className="rounded p-1 text-muted hover:bg-slate-100 hover:text-ink"
                        >
                          {revealedAccount ? (
                            <EyeOff className="h-4 w-4" aria-hidden="true" />
                          ) : (
                            <Eye className="h-4 w-4" aria-hidden="true" />
                          )}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                <p className="text-sm text-muted">No primary salary bank account added yet.</p>
              )}

              <div className="flex items-start gap-2 rounded-lg border border-primary/20 bg-primary-tint px-3 py-2 text-xs text-navy">
                <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                <span>
                  PayFlow encrypts account numbers at rest and never asks for ATM PINs, OTPs, or
                  internet banking passwords.
                </span>
              </div>
            </Card>
          </div>

          <Dialog
            open={bankDialogOpen}
            onClose={() => setBankDialogOpen(false)}
            title="Update primary salary bank account"
            description="Only bank details needed for salary transfers are collected. Previous accounts are archived in history."
          >
            <form
              onSubmit={bankForm.handleSubmit(onSaveBankAccount)}
              noValidate
              className="space-y-4"
            >
              <Input
                label="Bank name"
                placeholder="Guaranty Trust Bank"
                error={bankForm.formState.errors.bankName?.message}
                {...bankForm.register('bankName')}
              />
              <Input
                label="Bank code"
                placeholder="058"
                error={bankForm.formState.errors.bankCode?.message}
                {...bankForm.register('bankCode')}
              />
              <Input
                label="Account name"
                placeholder="Ada Okafor"
                error={bankForm.formState.errors.accountName?.message}
                {...bankForm.register('accountName')}
              />
              <Input
                label="Account number (10 digits)"
                placeholder="0123456789"
                inputMode="numeric"
                maxLength={10}
                error={bankForm.formState.errors.accountNumber?.message}
                {...bankForm.register('accountNumber')}
              />
              <div className="flex justify-end gap-2 pt-2">
                <Button variant="outline" onClick={() => setBankDialogOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" isLoading={bankForm.formState.isSubmitting}>
                  Save bank account
                </Button>
              </div>
            </form>
          </Dialog>
        </div>
      )}
    </AppShell>
  );
}
