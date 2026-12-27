'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { Plus, Search } from 'lucide-react';
import Link from 'next/link';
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
import {
  Department,
  Employee,
  EMPLOYMENT_STATUS_LABELS,
  EmploymentStatus,
  Position,
} from '@/types/employee';

const createEmployeeSchema = z.object({
  firstName: z.string().min(2, 'Enter first name'),
  middleName: z.string().optional(),
  lastName: z.string().min(2, 'Enter last name'),
  email: z.string().email('Enter a valid email address'),
  phone: z.string().optional(),
  departmentId: z.string().optional(),
  positionId: z.string().optional(),
  employmentType: z.enum(['FULL_TIME', 'PART_TIME', 'CONTRACT', 'INTERN']),
  employmentDate: z.string().min(1, 'Select employment date'),
});

type CreateEmployeeForm = z.infer<typeof createEmployeeSchema>;

const statusBadgeVariant = (status: EmploymentStatus) => {
  switch (status) {
    case 'ACTIVE':
      return 'success';
    case 'ON_LEAVE':
      return 'info';
    case 'SUSPENDED':
      return 'warning';
    case 'TERMINATED':
      return 'danger';
  }
};

export default function EmployeesPage() {
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [positions, setPositions] = useState<Position[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [deptFilter, setDeptFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [pageError, setPageError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null,
  );
  const [createOpen, setCreateOpen] = useState(false);

  const form = useForm<CreateEmployeeForm>({
    resolver: zodResolver(createEmployeeSchema),
    defaultValues: {
      employmentType: 'FULL_TIME',
      employmentDate: new Date().toISOString().slice(0, 10),
    },
  });

  const loadEmployees = useCallback(async (q: string, st: string, dep: string) => {
    const params = new URLSearchParams();
    if (q.trim()) params.set('search', q.trim());
    if (st) params.set('status', st);
    if (dep) params.set('departmentId', dep);
    const query = params.toString();
    const list = await apiRequest<Employee[]>(`/employees${query ? `?${query}` : ''}`);
    setEmployees(list);
  }, []);

  useEffect(() => {
    let active = true;

    async function init() {
      try {
        const me = await apiRequest<{ user: AuthUser }>('/auth/me');
        if (!active) return;
        setUser(me.user);

        const [depts, posList] = await Promise.all([
          apiRequest<Department[]>('/departments'),
          apiRequest<Position[]>('/departments/positions'),
        ]);
        if (!active) return;
        setDepartments(depts);
        setPositions(posList);
        await loadEmployees('', '', '');
      } catch (err) {
        if (!active) return;
        if (err instanceof ApiError && err.status === 401) {
          router.replace('/login');
          return;
        }
        setPageError(err instanceof ApiError ? err.message : 'Unable to load employees.');
      } finally {
        if (active) setLoading(false);
      }
    }

    init();
    return () => {
      active = false;
    };
  }, [router, loadEmployees]);

  useEffect(() => {
    if (!user) return;
    const timer = setTimeout(() => {
      loadEmployees(search, statusFilter, deptFilter).catch(() => {});
    }, 250);
    return () => clearTimeout(timer);
  }, [search, statusFilter, deptFilter, user, loadEmployees]);

  async function onCreateEmployee(values: CreateEmployeeForm) {
    setFeedback(null);
    try {
      const created = await apiRequest<Employee>('/employees', {
        method: 'POST',
        body: {
          ...values,
          departmentId: values.departmentId || undefined,
          positionId: values.positionId || undefined,
          phone: values.phone || undefined,
          middleName: values.middleName || undefined,
        },
      });
      await loadEmployees(search, statusFilter, deptFilter);
      setCreateOpen(false);
      form.reset({
        employmentType: 'FULL_TIME',
        employmentDate: new Date().toISOString().slice(0, 10),
      });
      setFeedback({
        type: 'success',
        message: `Employee ${created.firstName} ${created.lastName} (${created.employeeNumber}) added.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to register employee.',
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

  const canCreate =
    user.role === 'ORGANISATION_OWNER' ||
    user.role === 'COMPANY_ADMIN' ||
    user.role === 'HR_OFFICER';
  const activeDepartments = departments.filter((d) => !d.isArchived);

  return (
    <AppShell
      user={user}
      pageTitle="Employees"
      pageDescription="Search, filter, and manage employee records across your organisation."
      headerAction={
        canCreate && (
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add employee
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

          <Card className="p-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search name, email, or ID..."
                  aria-label="Search employees"
                  className="block h-10 w-full rounded-lg border border-border-subtle bg-surface pl-9 pr-3 text-sm text-ink placeholder:text-muted focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                />
              </div>

              <select
                value={deptFilter}
                onChange={(e) => setDeptFilter(e.target.value)}
                aria-label="Filter by department"
                className="block h-10 w-full rounded-lg border border-border-subtle bg-surface px-3 text-sm text-ink focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              >
                <option value="">All departments</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                aria-label="Filter by employment status"
                className="block h-10 w-full rounded-lg border border-border-subtle bg-surface px-3 text-sm text-ink focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              >
                <option value="">All statuses</option>
                <option value="ACTIVE">Active</option>
                <option value="ON_LEAVE">On leave</option>
                <option value="SUSPENDED">Suspended</option>
                <option value="TERMINATED">Terminated</option>
              </select>
            </div>
          </Card>

          <Card className="overflow-hidden p-0">
            {employees.length === 0 ? (
              <p className="px-6 py-10 text-center text-sm text-muted">
                {search || statusFilter || deptFilter
                  ? 'No employees match your current search or filters.'
                  : 'No employees registered yet. Click "Add employee" to get started.'}
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border-subtle bg-slate-50 text-xs font-medium uppercase tracking-wide text-muted">
                    <tr>
                      <th className="px-6 py-3">Employee</th>
                      <th className="px-6 py-3">ID</th>
                      <th className="px-6 py-3">Department</th>
                      <th className="px-6 py-3">Bank account</th>
                      <th className="px-6 py-3">Status</th>
                      <th className="px-6 py-3 text-right">Profile</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle">
                    {employees.map((emp) => (
                      <tr key={emp.id} className="hover:bg-primary-tint/40">
                        <td className="px-6 py-3.5">
                          <p className="font-medium text-ink">
                            {emp.firstName} {emp.lastName}
                          </p>
                          <p className="text-xs text-muted">{emp.email}</p>
                        </td>
                        <td className="px-6 py-3.5 tabular-nums text-ink">{emp.employeeNumber}</td>
                        <td className="px-6 py-3.5 text-muted">
                          <p className="text-ink">{emp.department?.name ?? 'Unassigned'}</p>
                          {emp.position && <p className="text-xs">{emp.position.title}</p>}
                        </td>
                        <td className="px-6 py-3.5 tabular-nums text-muted">
                          {emp.primaryBankAccount ? (
                            <span>
                              {emp.primaryBankAccount.bankName} ·{' '}
                              {emp.primaryBankAccount.maskedAccountNumber}
                            </span>
                          ) : (
                            <span className="text-xs text-warning">Not added</span>
                          )}
                        </td>
                        <td className="px-6 py-3.5">
                          <Badge variant={statusBadgeVariant(emp.employmentStatus)}>
                            {EMPLOYMENT_STATUS_LABELS[emp.employmentStatus]}
                          </Badge>
                        </td>
                        <td className="px-6 py-3.5 text-right">
                          <Link
                            href={`/employees/${emp.id}`}
                            className="text-sm font-medium text-primary hover:underline"
                          >
                            View
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Dialog
            open={createOpen}
            onClose={() => setCreateOpen(false)}
            title="Register employee"
            description="An employee number will be generated automatically within your organisation."
          >
            <form
              onSubmit={form.handleSubmit(onCreateEmployee)}
              noValidate
              className="space-y-4"
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <Input
                  label="First name"
                  error={form.formState.errors.firstName?.message}
                  {...form.register('firstName')}
                />
                <Input
                  label="Last name"
                  error={form.formState.errors.lastName?.message}
                  {...form.register('lastName')}
                />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Input
                  label="Email address"
                  type="email"
                  error={form.formState.errors.email?.message}
                  {...form.register('email')}
                />
                <Input label="Phone (optional)" {...form.register('phone')} />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Select label="Department" {...form.register('departmentId')}>
                  <option value="">Unassigned</option>
                  {activeDepartments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </Select>
                <Select label="Position" {...form.register('positionId')}>
                  <option value="">Unassigned</option>
                  {positions
                    .filter((p) => !p.isArchived)
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title}
                      </option>
                    ))}
                </Select>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Select label="Employment type" {...form.register('employmentType')}>
                  <option value="FULL_TIME">Full-time</option>
                  <option value="PART_TIME">Part-time</option>
                  <option value="CONTRACT">Contract</option>
                  <option value="INTERN">Intern</option>
                </Select>
                <Input
                  label="Employment date"
                  type="date"
                  error={form.formState.errors.employmentDate?.message}
                  {...form.register('employmentDate')}
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button variant="outline" onClick={() => setCreateOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" isLoading={form.formState.isSubmitting}>
                  Register employee
                </Button>
              </div>
            </form>
          </Dialog>
        </div>
      )}
    </AppShell>
  );
}
