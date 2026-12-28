'use client';

import { CheckCircle2, Plus, XCircle } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import { AppShell } from '@/components/layout/app-shell';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { ApiError, apiRequest } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { AuthUser } from '@/types/auth';
import { Employee } from '@/types/employee';

interface AttendanceRow {
  id: string;
  date: string;
  clockIn: string | null;
  clockOut: string | null;
  overtimeHours: number;
  status: string;
  notes: string | null;
  employee: { id: string; employeeNumber: string; firstName: string; lastName: string };
}

interface LeaveRow {
  id: string;
  leaveType: string;
  startDate: string;
  endDate: string;
  reason: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  employee: { id: string; employeeNumber: string; firstName: string; lastName: string };
}

export default function AttendancePage() {
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [records, setRecords] = useState<AttendanceRow[]>([]);
  const [leaves, setLeaves] = useState<LeaveRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null,
  );

  // Attendance form
  const [attOpen, setAttOpen] = useState(false);
  const [attEmployeeId, setAttEmployeeId] = useState('');
  const [attDate, setAttDate] = useState(new Date().toISOString().slice(0, 10));
  const [attClockIn, setAttClockIn] = useState('09:00');
  const [attClockOut, setAttClockOut] = useState('17:00');
  const [attOvertime, setAttOvertime] = useState('0');
  const [attStatus, setAttStatus] = useState('PRESENT');

  // Leave form
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [leaveEmployeeId, setLeaveEmployeeId] = useState('');
  const [leaveType, setLeaveType] = useState('ANNUAL');
  const [leaveStart, setLeaveStart] = useState('');
  const [leaveEnd, setLeaveEnd] = useState('');
  const [leaveReason, setLeaveReason] = useState('');

  const loadStaffData = useCallback(async () => {
    const [att, lv, emps] = await Promise.all([
      apiRequest<AttendanceRow[]>('/attendance'),
      apiRequest<LeaveRow[]>('/attendance/leave'),
      apiRequest<Employee[]>('/employees'),
    ]);
    setRecords(att);
    setLeaves(lv);
    setEmployees(emps);
    setAttEmployeeId((prev) => prev || emps[0]?.id || '');
    setLeaveEmployeeId((prev) => prev || emps[0]?.id || '');
  }, []);

  const loadMyData = useCallback(async () => {
    const [att, lv] = await Promise.all([
      apiRequest<AttendanceRow[]>('/attendance/my'),
      apiRequest<LeaveRow[]>('/attendance/leave/my'),
    ]);
    setRecords(att);
    setLeaves(lv);
  }, []);

  useEffect(() => {
    let active = true;

    async function init() {
      try {
        const me = await apiRequest<{ user: AuthUser }>('/auth/me');
        if (!active) return;
        setUser(me.user);

        if (me.user.role === 'EMPLOYEE') {
          await loadMyData();
        } else {
          await loadStaffData();
        }
      } catch (err) {
        if (!active) return;
        if (err instanceof ApiError && err.status === 401) {
          router.replace('/login');
          return;
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    init();
    return () => {
      active = false;
    };
  }, [router, loadStaffData, loadMyData]);

  async function handleSaveAttendance(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    try {
      await apiRequest('/attendance', {
        method: 'POST',
        body: {
          employeeId: attEmployeeId,
          date: attDate,
          clockIn: attClockIn || undefined,
          clockOut: attClockOut || undefined,
          overtimeHours: Number(attOvertime) || 0,
          status: attStatus,
        },
      });
      await loadStaffData();
      setAttOpen(false);
      setFeedback({ type: 'success', message: 'Attendance record saved.' });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to save attendance.',
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSubmitLeave(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    try {
      await apiRequest('/attendance/leave', {
        method: 'POST',
        body: {
          employeeId: user?.role === 'EMPLOYEE' ? undefined : leaveEmployeeId || undefined,
          leaveType,
          startDate: leaveStart,
          endDate: leaveEnd,
          reason: leaveReason,
        },
      });
      if (user?.role === 'EMPLOYEE') {
        await loadMyData();
      } else {
        await loadStaffData();
      }
      setLeaveOpen(false);
      setLeaveReason('');
      setFeedback({ type: 'success', message: 'Leave request submitted.' });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to submit leave request.',
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleReviewLeave(id: string, status: 'APPROVED' | 'REJECTED') {
    setFeedback(null);
    try {
      await apiRequest(`/attendance/leave/${id}/review`, {
        method: 'PATCH',
        body: { status },
      });
      await loadStaffData();
      setFeedback({
        type: 'success',
        message: `Leave request ${status.toLowerCase()}.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to review leave request.',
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

  const isHR =
    user.role === 'ORGANISATION_OWNER' ||
    user.role === 'COMPANY_ADMIN' ||
    user.role === 'HR_OFFICER';
  const canReview = isHR || user.role === 'MANAGER_APPROVER';

  return (
    <AppShell
      user={user}
      pageTitle="Attendance & leave"
      pageDescription="Track employee attendance, overtime, and leave requests."
      headerAction={
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => setLeaveOpen(true)}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Request leave
          </Button>
          {isHR && (
            <Button size="sm" onClick={() => setAttOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Record attendance
            </Button>
          )}
        </div>
      }
    >
      <div className="space-y-6">
        {feedback && (
          <Alert variant={feedback.type === 'success' ? 'success' : 'error'}>
            {feedback.message}
          </Alert>
        )}

        <>
            <Card className="overflow-hidden p-0">
              <div className="border-b border-border-subtle px-6 py-4">
                <h2 className="text-base font-semibold text-navy">Leave requests</h2>
              </div>
              {leaves.length === 0 ? (
                <p className="px-6 py-8 text-center text-sm text-muted">No leave requests yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-border-subtle bg-slate-50 text-xs font-medium uppercase tracking-wide text-muted">
                      <tr>
                        <th className="px-4 py-3">Employee</th>
                        <th className="px-4 py-3">Type</th>
                        <th className="px-4 py-3">Dates</th>
                        <th className="px-4 py-3">Status</th>
                        {canReview && <th className="px-4 py-3 text-right">Review</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-subtle">
                      {leaves.map((lv) => (
                        <tr key={lv.id}>
                          <td className="px-4 py-3">
                            <p className="font-medium text-ink">
                              {lv.employee.firstName} {lv.employee.lastName}
                            </p>
                            <p className="text-xs text-muted">{lv.reason}</p>
                          </td>
                          <td className="px-4 py-3 text-xs text-muted">{lv.leaveType}</td>
                          <td className="px-4 py-3 tabular-nums text-xs text-ink">
                            {formatDate(lv.startDate)} – {formatDate(lv.endDate)}
                          </td>
                          <td className="px-4 py-3">
                            <Badge
                              variant={
                                lv.status === 'APPROVED'
                                  ? 'success'
                                  : lv.status === 'REJECTED'
                                    ? 'danger'
                                    : 'warning'
                              }
                            >
                              {lv.status}
                            </Badge>
                          </td>
                          {canReview && (
                            <td className="px-4 py-3 text-right">
                              {lv.status === 'PENDING' && (
                                <div className="inline-flex items-center gap-2">
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => handleReviewLeave(lv.id, 'APPROVED')}
                                  >
                                    <CheckCircle2 className="h-3.5 w-3.5 text-success" />
                                    Approve
                                  </Button>
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => handleReviewLeave(lv.id, 'REJECTED')}
                                  >
                                    <XCircle className="h-3.5 w-3.5 text-danger" />
                                    Reject
                                  </Button>
                                </div>
                              )}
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
                <h2 className="text-base font-semibold text-navy">Attendance records</h2>
              </div>
              {records.length === 0 ? (
                <p className="px-6 py-8 text-center text-sm text-muted">
                  No attendance records logged yet.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-border-subtle bg-slate-50 text-xs font-medium uppercase tracking-wide text-muted">
                      <tr>
                        <th className="px-4 py-3">Date</th>
                        <th className="px-4 py-3">Employee</th>
                        <th className="px-4 py-3">Clock in / out</th>
                        <th className="px-4 py-3">Overtime</th>
                        <th className="px-4 py-3">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-subtle">
                      {records.map((r) => (
                        <tr key={r.id}>
                          <td className="px-4 py-3 tabular-nums text-ink">{formatDate(r.date)}</td>
                          <td className="px-4 py-3 font-medium text-ink">
                            {r.employee.firstName} {r.employee.lastName}
                          </td>
                          <td className="px-4 py-3 tabular-nums text-muted">
                            {r.clockIn ?? '—'} – {r.clockOut ?? '—'}
                          </td>
                          <td className="px-4 py-3 tabular-nums text-ink">{r.overtimeHours} hrs</td>
                          <td className="px-4 py-3">
                            <Badge variant={r.status === 'ABSENT' ? 'danger' : 'success'}>
                              {r.status}
                            </Badge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          </>

        <Dialog
          open={attOpen}
          onClose={() => setAttOpen(false)}
          title="Record employee attendance"
        >
          <form onSubmit={handleSaveAttendance} className="space-y-4">
            <Select
              label="Employee"
              value={attEmployeeId}
              onChange={(e) => setAttEmployeeId(e.target.value)}
            >
              {employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.employeeNumber} — {e.firstName} {e.lastName}
                </option>
              ))}
            </Select>
            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                label="Date"
                type="date"
                required
                value={attDate}
                onChange={(e) => setAttDate(e.target.value)}
              />
              <Select
                label="Status"
                value={attStatus}
                onChange={(e) => setAttStatus(e.target.value)}
              >
                <option value="PRESENT">Present</option>
                <option value="LATE">Late</option>
                <option value="ABSENT">Absent</option>
                <option value="ON_LEAVE">On leave</option>
              </Select>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <Input
                label="Clock in"
                type="time"
                value={attClockIn}
                onChange={(e) => setAttClockIn(e.target.value)}
              />
              <Input
                label="Clock out"
                type="time"
                value={attClockOut}
                onChange={(e) => setAttClockOut(e.target.value)}
              />
              <Input
                label="Overtime (hrs)"
                type="number"
                step="0.5"
                min="0"
                value={attOvertime}
                onChange={(e) => setAttOvertime(e.target.value)}
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setAttOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" isLoading={submitting}>
                Save attendance
              </Button>
            </div>
          </form>
        </Dialog>

        <Dialog open={leaveOpen} onClose={() => setLeaveOpen(false)} title="Submit leave request">
          <form onSubmit={handleSubmitLeave} className="space-y-4">
            {user.role !== 'EMPLOYEE' && (
              <Select
                label="Employee"
                value={leaveEmployeeId}
                onChange={(e) => setLeaveEmployeeId(e.target.value)}
              >
                {employees.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.employeeNumber} — {e.firstName} {e.lastName}
                  </option>
                ))}
              </Select>
            )}
            <Select
              label="Leave type"
              value={leaveType}
              onChange={(e) => setLeaveType(e.target.value)}
            >
              <option value="ANNUAL">Annual</option>
              <option value="SICK">Sick</option>
              <option value="CASUAL">Casual</option>
              <option value="MATERNITY">Maternity</option>
              <option value="PATERNITY">Paternity</option>
              <option value="UNPAID">Unpaid</option>
              <option value="OTHER">Other</option>
            </Select>
            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                label="Start date"
                type="date"
                required
                value={leaveStart}
                onChange={(e) => setLeaveStart(e.target.value)}
              />
              <Input
                label="End date"
                type="date"
                required
                value={leaveEnd}
                onChange={(e) => setLeaveEnd(e.target.value)}
              />
            </div>
            <Input
              label="Reason"
              required
              placeholder="Brief reason for leave"
              value={leaveReason}
              onChange={(e) => setLeaveReason(e.target.value)}
            />
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setLeaveOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" isLoading={submitting}>
                Submit request
              </Button>
            </div>
          </form>
        </Dialog>
      </div>
    </AppShell>
  );
}
