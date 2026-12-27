'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { Ban, CheckCircle2, MailPlus, RefreshCw } from 'lucide-react';
import { useRouter } from 'next/navigation';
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
import { Select } from '@/components/ui/select';
import { ApiError, apiRequest } from '@/lib/api';
import { AuthUser, ROLE_LABELS, UserRole } from '@/types/auth';
import { OrganisationInvitation, OrganisationMember } from '@/types/organisation';

const ASSIGNABLE_ROLES: UserRole[] = [
  'COMPANY_ADMIN',
  'HR_OFFICER',
  'PAYROLL_OFFICER',
  'MANAGER_APPROVER',
  'EMPLOYEE',
];

const inviteSchema = z.object({
  email: z.string().email('Enter a valid email address'),
  role: z.enum([
    'COMPANY_ADMIN',
    'HR_OFFICER',
    'PAYROLL_OFFICER',
    'MANAGER_APPROVER',
    'EMPLOYEE',
  ]),
});

type InviteFormValues = z.infer<typeof inviteSchema>;

export default function TeamPage() {
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [members, setMembers] = useState<OrganisationMember[]>([]);
  const [invitations, setInvitations] = useState<OrganisationInvitation[]>([]);
  const [loading, setLoading] = useState(true);
  const [pageError, setPageError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null,
  );
  const [inviteOpen, setInviteOpen] = useState(false);
  const [statusTarget, setStatusTarget] = useState<OrganisationMember | null>(null);
  const [statusUpdating, setStatusUpdating] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<InviteFormValues>({
    resolver: zodResolver(inviteSchema),
    defaultValues: { role: 'HR_OFFICER' },
  });

  const loadTeamData = useCallback(async () => {
    const [memberList, inviteList] = await Promise.all([
      apiRequest<OrganisationMember[]>('/users'),
      apiRequest<OrganisationInvitation[]>('/auth/invitations'),
    ]);
    setMembers(memberList);
    setInvitations(inviteList);
  }, []);

  useEffect(() => {
    let active = true;

    async function load() {
      try {
        const me = await apiRequest<{ user: AuthUser }>('/auth/me');
        if (!active) return;
        setUser(me.user);

        if (me.user.role !== 'ORGANISATION_OWNER' && me.user.role !== 'COMPANY_ADMIN') {
          setPageError('You do not have permission to manage team members.');
          return;
        }

        await loadTeamData();
      } catch (err) {
        if (!active) return;
        if (err instanceof ApiError && err.status === 401) {
          router.replace('/login');
          return;
        }
        setPageError(err instanceof ApiError ? err.message : 'Unable to load team members.');
      } finally {
        if (active) setLoading(false);
      }
    }

    load();
    return () => {
      active = false;
    };
  }, [router, loadTeamData]);

  async function onSendInvite(values: InviteFormValues) {
    setFeedback(null);
    try {
      await apiRequest('/auth/invitations', { method: 'POST', body: values });
      await loadTeamData();
      setInviteOpen(false);
      reset({ email: '', role: 'HR_OFFICER' });
      setFeedback({ type: 'success', message: `Invitation sent to ${values.email}.` });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to send invitation.',
      });
    }
  }

  async function handleConfirmStatusChange() {
    if (!statusTarget) return;
    setStatusUpdating(true);
    setFeedback(null);
    const nextStatus = statusTarget.status === 'SUSPENDED' ? 'ACTIVE' : 'SUSPENDED';

    try {
      await apiRequest(`/users/${statusTarget.id}/status`, {
        method: 'PATCH',
        body: { status: nextStatus },
      });
      await loadTeamData();
      setFeedback({
        type: 'success',
        message: `${statusTarget.firstName} ${statusTarget.lastName} is now ${
          nextStatus === 'SUSPENDED' ? 'suspended' : 'active'
        }.`,
      });
      setStatusTarget(null);
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to update account status.',
      });
    } finally {
      setStatusUpdating(false);
    }
  }

  async function handleInviteAction(id: string, action: 'resend' | 'revoke') {
    setFeedback(null);
    try {
      await apiRequest(`/auth/invitations/${id}/${action}`, { method: 'POST' });
      await loadTeamData();
      setFeedback({
        type: 'success',
        message: action === 'resend' ? 'Invitation resent.' : 'Invitation revoked.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof ApiError ? err.message : `Unable to ${action} invitation.`,
      });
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

  return (
    <AppShell
      user={user}
      pageTitle="Team & invitations"
      pageDescription="Manage user access, roles, and pending invitations for your organisation."
      headerAction={
        !pageError && (
          <Button onClick={() => setInviteOpen(true)}>
            <MailPlus className="h-4 w-4" aria-hidden="true" />
            Invite user
          </Button>
        )
      }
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

          <Card className="overflow-hidden p-0">
            <div className="border-b border-border-subtle px-6 py-4">
              <h2 className="text-base font-semibold text-navy">Organisation members</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border-subtle bg-slate-50 text-xs font-medium uppercase tracking-wide text-muted">
                  <tr>
                    <th className="px-6 py-3">Member</th>
                    <th className="px-6 py-3">Role</th>
                    <th className="px-6 py-3">Status</th>
                    <th className="px-6 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle">
                  {members.map((member) => {
                    const isSelf = member.id === user.id;
                    return (
                      <tr key={member.id} className="hover:bg-primary-tint/40">
                        <td className="px-6 py-3.5">
                          <p className="font-medium text-ink">
                            {member.firstName} {member.lastName}
                          </p>
                          <p className="text-xs text-muted">{member.email}</p>
                        </td>
                        <td className="px-6 py-3.5">
                          <Badge variant="info">{ROLE_LABELS[member.role]}</Badge>
                        </td>
                        <td className="px-6 py-3.5">
                          <Badge
                            variant={
                              member.status === 'ACTIVE'
                                ? 'success'
                                : member.status === 'SUSPENDED'
                                  ? 'danger'
                                  : 'warning'
                            }
                          >
                            {member.status === 'ACTIVE'
                              ? 'Active'
                              : member.status === 'SUSPENDED'
                                ? 'Suspended'
                                : 'Pending'}
                          </Badge>
                        </td>
                        <td className="px-6 py-3.5 text-right">
                          {isSelf ? (
                            <span className="text-xs text-muted">You</span>
                          ) : (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => setStatusTarget(member)}
                            >
                              {member.status === 'SUSPENDED' ? (
                                <>
                                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                                  Activate
                                </>
                              ) : (
                                <>
                                  <Ban className="h-3.5 w-3.5" aria-hidden="true" />
                                  Suspend
                                </>
                              )}
                            </Button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          <Card className="overflow-hidden p-0">
            <div className="border-b border-border-subtle px-6 py-4">
              <h2 className="text-base font-semibold text-navy">Invitations</h2>
            </div>
            {invitations.length === 0 ? (
              <p className="px-6 py-8 text-center text-sm text-muted">
                No invitations sent yet. Click &ldquo;Invite user&rdquo; to add team members.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border-subtle bg-slate-50 text-xs font-medium uppercase tracking-wide text-muted">
                    <tr>
                      <th className="px-6 py-3">Email</th>
                      <th className="px-6 py-3">Role</th>
                      <th className="px-6 py-3">Status</th>
                      <th className="px-6 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle">
                    {invitations.map((inv) => (
                      <tr key={inv.id} className="hover:bg-primary-tint/40">
                        <td className="px-6 py-3.5 font-medium text-ink">{inv.email}</td>
                        <td className="px-6 py-3.5">
                          <Badge variant="neutral">{ROLE_LABELS[inv.role]}</Badge>
                        </td>
                        <td className="px-6 py-3.5">
                          <Badge
                            variant={
                              inv.status === 'ACCEPTED'
                                ? 'success'
                                : inv.status === 'PENDING'
                                  ? 'warning'
                                  : 'danger'
                            }
                          >
                            {inv.status}
                          </Badge>
                        </td>
                        <td className="px-6 py-3.5 text-right">
                          {inv.status === 'PENDING' && (
                            <div className="inline-flex items-center gap-2">
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => handleInviteAction(inv.id, 'resend')}
                              >
                                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                                Resend
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => handleInviteAction(inv.id, 'revoke')}
                              >
                                Revoke
                              </Button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Dialog
            open={inviteOpen}
            onClose={() => setInviteOpen(false)}
            title="Invite team member"
            description="Send an invitation link to add a user to your organisation."
          >
            <form onSubmit={handleSubmit(onSendInvite)} noValidate className="space-y-4">
              <Input
                label="Email address"
                type="email"
                placeholder="colleague@company.ng"
                error={errors.email?.message}
                {...register('email')}
              />
              <Select label="Role" error={errors.role?.message} {...register('role')}>
                {ASSIGNABLE_ROLES.map((role) => (
                  <option key={role} value={role}>
                    {ROLE_LABELS[role]}
                  </option>
                ))}
              </Select>
              <div className="flex justify-end gap-2 pt-2">
                <Button variant="outline" onClick={() => setInviteOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" isLoading={isSubmitting}>
                  Send invitation
                </Button>
              </div>
            </form>
          </Dialog>

          <Dialog
            open={Boolean(statusTarget)}
            onClose={() => setStatusTarget(null)}
            title={
              statusTarget?.status === 'SUSPENDED'
                ? 'Activate user account?'
                : 'Suspend user account?'
            }
            description={
              statusTarget?.status === 'SUSPENDED'
                ? `${statusTarget.firstName} ${statusTarget.lastName} will regain access to this organisation.`
                : `${statusTarget?.firstName} ${statusTarget?.lastName} will immediately lose access and active sessions will be revoked.`
            }
          >
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setStatusTarget(null)}>
                Cancel
              </Button>
              <Button
                variant={statusTarget?.status === 'SUSPENDED' ? 'primary' : 'danger'}
                isLoading={statusUpdating}
                onClick={handleConfirmStatusChange}
              >
                {statusTarget?.status === 'SUSPENDED' ? 'Activate account' : 'Suspend account'}
              </Button>
            </div>
          </Dialog>
        </div>
      )}
    </AppShell>
  );
}
