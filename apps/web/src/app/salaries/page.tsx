'use client';

import { Calendar, Plus, Scale, Trash2, Wallet } from 'lucide-react';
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
import { formatCurrency, formatDate } from '@/lib/format';
import { AuthUser } from '@/types/auth';
import { Employee } from '@/types/employee';
import {
  ComponentCategory,
  ComponentRecurrence,
  PayrollPeriod,
  RoundingMode,
  SalaryStructure,
  StatutoryRuleVersion,
} from '@/types/salary';

interface DraftComponent {
  name: string;
  category: ComponentCategory;
  recurrence: ComponentRecurrence;
  amount: string;
  isTaxable: boolean;
  isPensionable: boolean;
}

export default function SalariesPage() {
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [selectedEmployeeId, setSelectedEmployeeId] = useState('');
  const [salaryHistory, setSalaryHistory] = useState<SalaryStructure[]>([]);
  const [periods, setPeriods] = useState<PayrollPeriod[]>([]);
  const [rules, setRules] = useState<StatutoryRuleVersion[]>([]);
  const [loading, setLoading] = useState(true);
  const [pageError, setPageError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null,
  );

  // Dialog toggles
  const [periodOpen, setPeriodOpen] = useState(false);
  const [ruleOpen, setRuleOpen] = useState(false);
  const [salaryOpen, setSalaryOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Period form state
  const [periodName, setPeriodName] = useState('');
  const [periodStart, setPeriodStart] = useState('');
  const [periodEnd, setPeriodEnd] = useState('');
  const [periodPayDate, setPeriodPayDate] = useState('');

  // Rule form state (populated from the latest saved DB rule when available)
  const [ruleName, setRuleName] = useState('');
  const [ruleEffectiveFrom, setRuleEffectiveFrom] = useState(
    new Date().toISOString().slice(0, 10),
  );
  const [employeePensionRate, setEmployeePensionRate] = useState('');
  const [employerPensionRate, setEmployerPensionRate] = useState('');
  const [roundingMode, setRoundingMode] = useState<RoundingMode>('HALF_UP');
  const [payeBandsJson, setPayeBandsJson] = useState('');

  // Salary form state
  const [basicSalary, setBasicSalary] = useState('');
  const [salaryEffectiveFrom, setSalaryEffectiveFrom] = useState(
    new Date().toISOString().slice(0, 10),
  );
  const [salaryNotes, setSalaryNotes] = useState('');
  const [components, setComponents] = useState<DraftComponent[]>([
    {
      name: 'Housing Allowance',
      category: 'EARNING',
      recurrence: 'RECURRING',
      amount: '',
      isTaxable: true,
      isPensionable: true,
    },
    {
      name: 'Transport Allowance',
      category: 'EARNING',
      recurrence: 'RECURRING',
      amount: '',
      isTaxable: true,
      isPensionable: true,
    },
  ]);

  const loadConfigData = useCallback(async () => {
    const [periodList, ruleList, empList] = await Promise.all([
      apiRequest<PayrollPeriod[]>('/salaries/periods'),
      apiRequest<StatutoryRuleVersion[]>('/salaries/statutory-rules'),
      apiRequest<Employee[]>('/employees'),
    ]);
    setPeriods(periodList);
    setRules(ruleList);
    setEmployees(empList);
    setSelectedEmployeeId((prev) => prev || empList[0]?.id || '');

    const activeRule = ruleList.find((r) => r.isActive) ?? ruleList[0];
    if (activeRule) {
      setRuleName((prev) => prev || activeRule.name);
      setEmployeePensionRate((prev) => prev || String(activeRule.employeePensionRate));
      setEmployerPensionRate((prev) => prev || String(activeRule.employerPensionRate));
      setRoundingMode(activeRule.roundingMode);
      setPayeBandsJson((prev) => prev || JSON.stringify(activeRule.payeBands, null, 2));
    }
  }, []);

  const loadSalaryHistory = useCallback(async (employeeId: string) => {
    if (!employeeId) {
      setSalaryHistory([]);
      return;
    }
    const history = await apiRequest<SalaryStructure[]>(`/salaries/employees/${employeeId}`);
    setSalaryHistory(history);
  }, []);

  useEffect(() => {
    let active = true;

    async function init() {
      try {
        const me = await apiRequest<{ user: AuthUser }>('/auth/me');
        if (!active) return;
        setUser(me.user);
        await loadConfigData();
      } catch (err) {
        if (!active) return;
        if (err instanceof ApiError && err.status === 401) {
          router.replace('/login');
          return;
        }
        setPageError(err instanceof ApiError ? err.message : 'Unable to load salary settings.');
      } finally {
        if (active) setLoading(false);
      }
    }

    init();
    return () => {
      active = false;
    };
  }, [router, loadConfigData]);

  useEffect(() => {
    if (!selectedEmployeeId) return;
    loadSalaryHistory(selectedEmployeeId).catch(() => {});
  }, [selectedEmployeeId, loadSalaryHistory]);

  async function handleCreatePeriod(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    try {
      await apiRequest('/salaries/periods', {
        method: 'POST',
        body: {
          name: periodName,
          startDate: periodStart,
          endDate: periodEnd,
          payDate: periodPayDate,
        },
      });
      await loadConfigData();
      setPeriodOpen(false);
      setPeriodName('');
      setPeriodStart('');
      setPeriodEnd('');
      setPeriodPayDate('');
      setFeedback({ type: 'success', message: 'Payroll period created.' });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to create payroll period.',
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCreateRule(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    try {
      const parsedBands = JSON.parse(payeBandsJson);
      await apiRequest('/salaries/statutory-rules', {
        method: 'POST',
        body: {
          name: ruleName,
          effectiveFrom: ruleEffectiveFrom,
          payeEnabled: true,
          payeBands: parsedBands,
          pensionEnabled: true,
          employeePensionRate: Number(employeePensionRate),
          employerPensionRate: Number(employerPensionRate),
          roundingMode,
        },
      });
      await loadConfigData();
      setRuleOpen(false);
      setFeedback({ type: 'success', message: 'New statutory rule version saved.' });
    } catch (err) {
      setFeedback({
        type: 'error',
        message:
          err instanceof ApiError
            ? err.message
            : 'Invalid PAYE bands JSON or unable to save statutory rule.',
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCreateSalary(e: FormEvent) {
    e.preventDefault();
    if (!selectedEmployeeId) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const cleanedComponents = components
        .filter((c) => c.name.trim() && Number(c.amount) > 0)
        .map((c) => ({
          name: c.name.trim(),
          category: c.category,
          recurrence: c.recurrence,
          amount: Number(c.amount),
          isTaxable: c.isTaxable,
          isPensionable: c.isPensionable,
        }));

      await apiRequest('/salaries/structures', {
        method: 'POST',
        body: {
          employeeId: selectedEmployeeId,
          basicSalary: Number(basicSalary),
          effectiveFrom: salaryEffectiveFrom,
          notes: salaryNotes || undefined,
          components: cleanedComponents,
        },
      });
      await loadSalaryHistory(selectedEmployeeId);
      setSalaryOpen(false);
      setBasicSalary('');
      setSalaryNotes('');
      setFeedback({
        type: 'success',
        message: 'Salary structure saved. Previous structure has been archived in history.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to save salary structure.',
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

  const canConfigure =
    user.role === 'ORGANISATION_OWNER' ||
    user.role === 'COMPANY_ADMIN' ||
    user.role === 'PAYROLL_OFFICER';

  return (
    <AppShell
      user={user}
      pageTitle="Salaries & payroll rules"
      pageDescription="Configure employee salary structures, payroll periods, and effective-dated statutory rules."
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

          {/* Statutory rules */}
          <Card className="space-y-4">
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
              <div className="flex items-center gap-2">
                <Scale className="h-5 w-5 text-primary" aria-hidden="true" />
                <div>
                  <h2 className="text-base font-semibold text-navy">Statutory rule versions</h2>
                  <p className="text-xs text-muted">
                    Configurable PAYE tax bands and pension rates (effective-date versioned).
                  </p>
                </div>
              </div>
              {canConfigure && (
                <Button variant="outline" size="sm" onClick={() => setRuleOpen(true)}>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  New rule version
                </Button>
              )}
            </div>

            {rules.length === 0 ? (
              <Alert variant="warning" title="No statutory rule configured">
                Add an active statutory rule version before running payroll calculations.
              </Alert>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border-subtle bg-slate-50 text-xs font-medium uppercase tracking-wide text-muted">
                    <tr>
                      <th className="px-4 py-2.5">Rule</th>
                      <th className="px-4 py-2.5">Version</th>
                      <th className="px-4 py-2.5">Effective</th>
                      <th className="px-4 py-2.5">Pension (Emp / Er)</th>
                      <th className="px-4 py-2.5">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle">
                    {rules.map((r) => (
                      <tr key={r.id}>
                        <td className="px-4 py-3 font-medium text-ink">{r.name}</td>
                        <td className="px-4 py-3 tabular-nums text-muted">v{r.version}</td>
                        <td className="px-4 py-3 tabular-nums text-muted">
                          {formatDate(r.effectiveFrom)}
                        </td>
                        <td className="px-4 py-3 tabular-nums text-ink">
                          {r.employeePensionRate}% / {r.employerPensionRate}%
                        </td>
                        <td className="px-4 py-3">
                          <Badge variant={r.isActive ? 'success' : 'neutral'}>
                            {r.isActive ? 'Active' : 'Historical'}
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          {/* Payroll periods */}
          <Card className="space-y-4">
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
              <div className="flex items-center gap-2">
                <Calendar className="h-5 w-5 text-primary" aria-hidden="true" />
                <h2 className="text-base font-semibold text-navy">Payroll periods</h2>
              </div>
              {canConfigure && (
                <Button variant="outline" size="sm" onClick={() => setPeriodOpen(true)}>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Create period
                </Button>
              )}
            </div>

            {periods.length === 0 ? (
              <p className="text-sm text-muted">No payroll periods created yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border-subtle bg-slate-50 text-xs font-medium uppercase tracking-wide text-muted">
                    <tr>
                      <th className="px-4 py-2.5">Period</th>
                      <th className="px-4 py-2.5">Start – End</th>
                      <th className="px-4 py-2.5">Pay date</th>
                      <th className="px-4 py-2.5">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle">
                    {periods.map((p) => (
                      <tr key={p.id}>
                        <td className="px-4 py-3 font-medium text-ink">{p.name}</td>
                        <td className="px-4 py-3 tabular-nums text-muted">
                          {formatDate(p.startDate)} – {formatDate(p.endDate)}
                        </td>
                        <td className="px-4 py-3 tabular-nums text-ink">{formatDate(p.payDate)}</td>
                        <td className="px-4 py-3">
                          <Badge variant={p.status === 'OPEN' ? 'info' : 'neutral'}>
                            {p.status}
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          {/* Employee salary structures */}
          <Card className="space-y-4">
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
              <div className="w-full max-w-sm space-y-1.5">
                <div className="flex items-center gap-2">
                  <Wallet className="h-5 w-5 text-primary" aria-hidden="true" />
                  <h2 className="text-base font-semibold text-navy">Employee salary structures</h2>
                </div>
                <Select
                  label="Select employee"
                  value={selectedEmployeeId}
                  onChange={(e) => setSelectedEmployeeId(e.target.value)}
                >
                  {employees.length === 0 ? (
                    <option value="">No employees registered</option>
                  ) : (
                    employees.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.employeeNumber} — {emp.firstName} {emp.lastName}
                      </option>
                    ))
                  )}
                </Select>
              </div>
              {canConfigure && selectedEmployeeId && (
                <Button size="sm" onClick={() => setSalaryOpen(true)}>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Set salary structure
                </Button>
              )}
            </div>

            {salaryHistory.length === 0 ? (
              <p className="text-sm text-muted">
                No salary structure configured for this employee yet.
              </p>
            ) : (
              <div className="space-y-3">
                {salaryHistory.map((s) => (
                  <div
                    key={s.id}
                    className="rounded-lg border border-border-subtle bg-slate-50/70 p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Badge variant={s.isActive ? 'success' : 'neutral'}>
                          {s.isActive ? 'Active' : 'Historical'}
                        </Badge>
                        <span className="text-xs tabular-nums text-muted">
                          Effective {formatDate(s.effectiveFrom)}
                          {s.effectiveTo ? ` to ${formatDate(s.effectiveTo)}` : ''}
                        </span>
                      </div>
                      <span className="text-sm font-semibold tabular-nums text-navy">
                        Gross: {formatCurrency(s.summary.grossSalary)}
                      </span>
                    </div>

                    <div className="mt-3 grid gap-2 text-sm sm:grid-cols-4">
                      <div>
                        <span className="text-xs text-muted">Basic</span>
                        <p className="font-medium tabular-nums text-ink">
                          {formatCurrency(s.summary.basicSalary)}
                        </p>
                      </div>
                      <div>
                        <span className="text-xs text-muted">Allowances</span>
                        <p className="font-medium tabular-nums text-success">
                          +{formatCurrency(s.summary.totalAllowances)}
                        </p>
                      </div>
                      <div>
                        <span className="text-xs text-muted">Configured deductions</span>
                        <p className="font-medium tabular-nums text-danger">
                          -{formatCurrency(s.summary.totalDeductions)}
                        </p>
                      </div>
                      <div>
                        <span className="text-xs text-muted">Preview net (pre-statutory)</span>
                        <p className="font-semibold tabular-nums text-navy">
                          {formatCurrency(s.summary.configuredNetPreview)}
                        </p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>

          {/* Create Period Dialog */}
          <Dialog
            open={periodOpen}
            onClose={() => setPeriodOpen(false)}
            title="Create payroll period"
          >
            <form onSubmit={handleCreatePeriod} className="space-y-4">
              <Input
                label="Period name"
                placeholder="December 2026"
                required
                value={periodName}
                onChange={(e) => setPeriodName(e.target.value)}
              />
              <div className="grid gap-4 sm:grid-cols-2">
                <Input
                  label="Start date"
                  type="date"
                  required
                  value={periodStart}
                  onChange={(e) => setPeriodStart(e.target.value)}
                />
                <Input
                  label="End date"
                  type="date"
                  required
                  value={periodEnd}
                  onChange={(e) => setPeriodEnd(e.target.value)}
                />
              </div>
              <Input
                label="Pay date"
                type="date"
                required
                value={periodPayDate}
                onChange={(e) => setPeriodPayDate(e.target.value)}
              />
              <div className="flex justify-end gap-2 pt-2">
                <Button variant="outline" onClick={() => setPeriodOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" isLoading={submitting}>
                  Create period
                </Button>
              </div>
            </form>
          </Dialog>

          {/* Create Statutory Rule Dialog */}
          <Dialog
            open={ruleOpen}
            onClose={() => setRuleOpen(false)}
            title="Create statutory rule version"
            description="Creates a new active version and preserves all previous versions for historical payrolls."
          >
            <form onSubmit={handleCreateRule} className="space-y-4">
              <Input
                label="Rule name"
                required
                value={ruleName}
                onChange={(e) => setRuleName(e.target.value)}
              />
              <div className="grid gap-4 sm:grid-cols-2">
                <Input
                  label="Effective from"
                  type="date"
                  required
                  value={ruleEffectiveFrom}
                  onChange={(e) => setRuleEffectiveFrom(e.target.value)}
                />
                <Select
                  label="Rounding mode"
                  value={roundingMode}
                  onChange={(e) => setRoundingMode(e.target.value as RoundingMode)}
                >
                  <option value="HALF_UP">Half up (standard)</option>
                  <option value="DOWN">Round down</option>
                  <option value="UP">Round up</option>
                </Select>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Input
                  label="Employee pension (%)"
                  type="number"
                  step="0.01"
                  value={employeePensionRate}
                  onChange={(e) => setEmployeePensionRate(e.target.value)}
                />
                <Input
                  label="Employer pension (%)"
                  type="number"
                  step="0.01"
                  value={employerPensionRate}
                  onChange={(e) => setEmployerPensionRate(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-sm font-medium text-ink">
                  Annual PAYE bands (JSON)
                </label>
                <textarea
                  rows={6}
                  value={payeBandsJson}
                  onChange={(e) => setPayeBandsJson(e.target.value)}
                  className="block w-full rounded-lg border border-border-subtle bg-surface p-3 font-mono text-xs text-ink focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                />
                <p className="text-xs text-muted">
                  Review statutory rates against current Nigerian tax law before production use.
                </p>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button variant="outline" onClick={() => setRuleOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" isLoading={submitting}>
                  Save rule version
                </Button>
              </div>
            </form>
          </Dialog>

          {/* Create Salary Structure Dialog */}
          <Dialog
            open={salaryOpen}
            onClose={() => setSalaryOpen(false)}
            title="Set employee salary structure"
            description="Saving a new structure archives the previous active structure while preserving history."
          >
            <form onSubmit={handleCreateSalary} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <Input
                  label="Basic salary (monthly)"
                  type="number"
                  step="0.01"
                  required
                  placeholder="200000"
                  value={basicSalary}
                  onChange={(e) => setBasicSalary(e.target.value)}
                />
                <Input
                  label="Effective from"
                  type="date"
                  required
                  value={salaryEffectiveFrom}
                  onChange={(e) => setSalaryEffectiveFrom(e.target.value)}
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium text-ink">Allowances & deductions</span>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      setComponents((prev) => [
                        ...prev,
                        {
                          name: '',
                          category: 'EARNING',
                          recurrence: 'RECURRING',
                          amount: '',
                          isTaxable: true,
                          isPensionable: false,
                        },
                      ])
                    }
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Add item
                  </Button>
                </div>

                {components.map((comp, index) => (
                  <div key={index} className="grid grid-cols-12 items-end gap-2">
                    <div className="col-span-5">
                      <Input
                        placeholder="Item name"
                        value={comp.name}
                        onChange={(e) =>
                          setComponents((prev) =>
                            prev.map((item, i) =>
                              i === index ? { ...item, name: e.target.value } : item,
                            ),
                          )
                        }
                      />
                    </div>
                    <div className="col-span-3">
                      <Select
                        value={comp.category}
                        onChange={(e) =>
                          setComponents((prev) =>
                            prev.map((item, i) =>
                              i === index
                                ? { ...item, category: e.target.value as ComponentCategory }
                                : item,
                            ),
                          )
                        }
                      >
                        <option value="EARNING">Earning</option>
                        <option value="DEDUCTION">Deduction</option>
                      </Select>
                    </div>
                    <div className="col-span-3">
                      <Input
                        type="number"
                        step="0.01"
                        placeholder="0.00"
                        value={comp.amount}
                        onChange={(e) =>
                          setComponents((prev) =>
                            prev.map((item, i) =>
                              i === index ? { ...item, amount: e.target.value } : item,
                            ),
                          )
                        }
                      />
                    </div>
                    <button
                      type="button"
                      aria-label="Remove item"
                      onClick={() => setComponents((prev) => prev.filter((_, i) => i !== index))}
                      className="col-span-1 flex h-10 items-center justify-center rounded-lg text-muted hover:bg-red-50 hover:text-danger"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>

              <Input
                label="Notes (optional)"
                placeholder="Annual review / promotion"
                value={salaryNotes}
                onChange={(e) => setSalaryNotes(e.target.value)}
              />

              <div className="flex justify-end gap-2 pt-2">
                <Button variant="outline" onClick={() => setSalaryOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" isLoading={submitting}>
                  Save salary structure
                </Button>
              </div>
            </form>
          </Dialog>
        </div>
      )}
    </AppShell>
  );
}
