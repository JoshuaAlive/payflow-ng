'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { Archive, Plus, RotateCcw } from 'lucide-react';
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
import { AuthUser } from '@/types/auth';
import { Department, Position } from '@/types/employee';

const departmentSchema = z.object({
  name: z.string().min(2, 'Enter a department name'),
  description: z.string().max(250).optional(),
});

const positionSchema = z.object({
  title: z.string().min(2, 'Enter a job position title'),
  departmentId: z.string().uuid('Select a department'),
  description: z.string().max(250).optional(),
});

type DepartmentForm = z.infer<typeof departmentSchema>;
type PositionForm = z.infer<typeof positionSchema>;

export default function DepartmentsPage() {
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [positions, setPositions] = useState<Position[]>([]);
  const [loading, setLoading] = useState(true);
  const [pageError, setPageError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null,
  );
  const [deptDialogOpen, setDeptDialogOpen] = useState(false);
  const [posDialogOpen, setPosDialogOpen] = useState(false);

  const deptForm = useForm<DepartmentForm>({ resolver: zodResolver(departmentSchema) });
  const posForm = useForm<PositionForm>({ resolver: zodResolver(positionSchema) });

  const loadData = useCallback(async () => {
    const [depts, posList] = await Promise.all([
      apiRequest<Department[]>('/departments'),
      apiRequest<Position[]>('/departments/positions'),
    ]);
    setDepartments(depts);
    setPositions(posList);
  }, []);

  useEffect(() => {
    let active = true;

    async function load() {
      try {
        const me = await apiRequest<{ user: AuthUser }>('/auth/me');
        if (!active) return;
        setUser(me.user);
        await loadData();
      } catch (err) {
        if (!active) return;
        if (err instanceof ApiError && err.status === 401) {
          router.replace('/login');
          return;
        }
        setPageError(err instanceof ApiError ? err.message : 'Unable to load departments.');
      } finally {
        if (active) setLoading(false);
      }
    }

    load();
    return () => {
      active = false;
    };
  }, [router, loadData]);

  async function onCreateDepartment(values: DepartmentForm) {
    setFeedback(null);
    try {
      await apiRequest('/departments', { method: 'POST', body: values });
      await loadData();
      setDeptDialogOpen(false);
      deptForm.reset();
      setFeedback({ type: 'success', message: `Department "${values.name}" created.` });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to create department.',
      });
    }
  }

  async function onCreatePosition(values: PositionForm) {
    setFeedback(null);
    try {
      await apiRequest('/departments/positions', { method: 'POST', body: values });
      await loadData();
      setPosDialogOpen(false);
      posForm.reset();
      setFeedback({ type: 'success', message: `Position "${values.title}" created.` });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to create position.',
      });
    }
  }

  async function toggleDepartmentArchive(dept: Department) {
    setFeedback(null);
    const endpoint = dept.isArchived
      ? `/departments/${dept.id}/reactivate`
      : `/departments/${dept.id}/archive`;
    try {
      await apiRequest(endpoint, { method: 'PATCH' });
      await loadData();
      setFeedback({
        type: 'success',
        message: dept.isArchived
          ? `${dept.name} reactivated.`
          : `${dept.name} archived.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to update department.',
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

  const canEdit =
    user.role === 'ORGANISATION_OWNER' ||
    user.role === 'COMPANY_ADMIN' ||
    user.role === 'HR_OFFICER';
  const activeDepartments = departments.filter((d) => !d.isArchived);

  return (
    <AppShell
      user={user}
      pageTitle="Departments & positions"
      pageDescription="Organise teams and job positions for employee records and reporting."
      headerAction={
        canEdit && (
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" onClick={() => setPosDialogOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add position
            </Button>
            <Button onClick={() => setDeptDialogOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add department
            </Button>
          </div>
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
              <h2 className="text-base font-semibold text-navy">Departments</h2>
            </div>
            {departments.length === 0 ? (
              <p className="px-6 py-8 text-center text-sm text-muted">
                No departments yet. Create your first department to organise employees.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border-subtle bg-slate-50 text-xs font-medium uppercase tracking-wide text-muted">
                    <tr>
                      <th className="px-6 py-3">Department</th>
                      <th className="px-6 py-3">Positions</th>
                      <th className="px-6 py-3">Employees</th>
                      <th className="px-6 py-3">Status</th>
                      {canEdit && <th className="px-6 py-3 text-right">Action</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle">
                    {departments.map((dept) => (
                      <tr key={dept.id} className="hover:bg-primary-tint/40">
                        <td className="px-6 py-3.5">
                          <p className="font-medium text-ink">{dept.name}</p>
                          {dept.description && (
                            <p className="text-xs text-muted">{dept.description}</p>
                          )}
                        </td>
                        <td className="px-6 py-3.5 tabular-nums text-ink">
                          {dept._count?.positions ?? 0}
                        </td>
                        <td className="px-6 py-3.5 tabular-nums text-ink">
                          {dept._count?.employees ?? 0}
                        </td>
                        <td className="px-6 py-3.5">
                          <Badge variant={dept.isArchived ? 'warning' : 'success'}>
                            {dept.isArchived ? 'Archived' : 'Active'}
                          </Badge>
                        </td>
                        {canEdit && (
                          <td className="px-6 py-3.5 text-right">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => toggleDepartmentArchive(dept)}
                            >
                              {dept.isArchived ? (
                                <>
                                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                                  Reactivate
                                </>
                              ) : (
                                <>
                                  <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                                  Archive
                                </>
                              )}
                            </Button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Card className="overflow-hidden p-0">
            <div className="border-b border-border-subtle px-6 py-4">
              <h2 className="text-base font-semibold text-navy">Job positions</h2>
            </div>
            {positions.length === 0 ? (
              <p className="px-6 py-8 text-center text-sm text-muted">
                No job positions configured yet.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border-subtle bg-slate-50 text-xs font-medium uppercase tracking-wide text-muted">
                    <tr>
                      <th className="px-6 py-3">Position title</th>
                      <th className="px-6 py-3">Department</th>
                      <th className="px-6 py-3">Employees</th>
                      <th className="px-6 py-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle">
                    {positions.map((pos) => (
                      <tr key={pos.id} className="hover:bg-primary-tint/40">
                        <td className="px-6 py-3.5 font-medium text-ink">{pos.title}</td>
                        <td className="px-6 py-3.5 text-muted">{pos.department.name}</td>
                        <td className="px-6 py-3.5 tabular-nums text-ink">
                          {pos._count?.employees ?? 0}
                        </td>
                        <td className="px-6 py-3.5">
                          <Badge variant={pos.isArchived ? 'warning' : 'success'}>
                            {pos.isArchived ? 'Archived' : 'Active'}
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Dialog
            open={deptDialogOpen}
            onClose={() => setDeptDialogOpen(false)}
            title="Create department"
          >
            <form
              onSubmit={deptForm.handleSubmit(onCreateDepartment)}
              noValidate
              className="space-y-4"
            >
              <Input
                label="Department name"
                placeholder="Engineering"
                error={deptForm.formState.errors.name?.message}
                {...deptForm.register('name')}
              />
              <Input
                label="Description (optional)"
                placeholder="Product engineering and infrastructure"
                error={deptForm.formState.errors.description?.message}
                {...deptForm.register('description')}
              />
              <div className="flex justify-end gap-2 pt-2">
                <Button variant="outline" onClick={() => setDeptDialogOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" isLoading={deptForm.formState.isSubmitting}>
                  Create department
                </Button>
              </div>
            </form>
          </Dialog>

          <Dialog
            open={posDialogOpen}
            onClose={() => setPosDialogOpen(false)}
            title="Create job position"
          >
            <form
              onSubmit={posForm.handleSubmit(onCreatePosition)}
              noValidate
              className="space-y-4"
            >
              <Input
                label="Position title"
                placeholder="Senior Backend Engineer"
                error={posForm.formState.errors.title?.message}
                {...posForm.register('title')}
              />
              <Select
                label="Department"
                error={posForm.formState.errors.departmentId?.message}
                {...posForm.register('departmentId')}
              >
                <option value="">Select department</option>
                {activeDepartments.map((dept) => (
                  <option key={dept.id} value={dept.id}>
                    {dept.name}
                  </option>
                ))}
              </Select>
              <Input
                label="Description (optional)"
                placeholder="Core backend services and APIs"
                error={posForm.formState.errors.description?.message}
                {...posForm.register('description')}
              />
              <div className="flex justify-end gap-2 pt-2">
                <Button variant="outline" onClick={() => setPosDialogOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" isLoading={posForm.formState.isSubmitting}>
                  Create position
                </Button>
              </div>
            </form>
          </Dialog>
        </div>
      )}
    </AppShell>
  );
}
