import { ArrowRight, Building2, Lock, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { Card } from '@/components/ui/card';

export default function HomePage() {
  return (
    <main className="min-h-screen bg-page">
      <header className="border-b border-border-subtle bg-surface">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <div className="inline-flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-navy text-white">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="text-lg font-semibold tracking-tight text-navy">PayFlow</span>
          </div>
          <div className="flex items-center gap-3">
            <Link
              href="/login"
              className="rounded-lg px-3.5 py-2 text-sm font-medium text-ink transition-colors hover:bg-slate-100"
            >
              Sign in
            </Link>
            <Link
              href="/register"
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700"
            >
              Create organisation
            </Link>
          </div>
        </div>
      </header>

      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-24">
        <div className="max-w-2xl">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/20 bg-primary-tint px-3 py-1 text-xs font-medium text-primary">
            Multi-Tenant Payroll SaaS · Nigeria
          </span>
          <h1 className="mt-5 text-3xl font-semibold tracking-tight text-navy sm:text-4xl">
            Accurate, auditable payroll for modern organisations.
          </h1>
          <p className="mt-4 text-base text-muted">
            Manage employee records, salary structures, approvals, direct bank payouts, and
            payslips from one secure platform built for accountability.
          </p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Link
              href="/register"
              className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-primary px-5 text-sm font-medium text-white transition-colors hover:bg-blue-700"
            >
              Get started
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link
              href="/login"
              className="inline-flex h-11 items-center justify-center rounded-lg border border-border-subtle bg-surface px-5 text-sm font-medium text-ink transition-colors hover:bg-primary-tint"
            >
              Sign in to your account
            </Link>
          </div>
        </div>

        <div className="mt-14 grid gap-4 sm:grid-cols-3">
          <Card>
            <Building2 className="h-5 w-5 text-primary" aria-hidden="true" />
            <h2 className="mt-3 text-base font-semibold text-navy">Tenant-isolated workspaces</h2>
            <p className="mt-1.5 text-sm text-muted">
              Every organisation&apos;s employees, payroll runs, and documents remain strictly
              isolated.
            </p>
          </Card>
          <Card>
            <Lock className="h-5 w-5 text-primary" aria-hidden="true" />
            <h2 className="mt-3 text-base font-semibold text-navy">Role-based access control</h2>
            <p className="mt-1.5 text-sm text-muted">
              Clear separation of duties between HR, payroll preparation, approvals, and employees.
            </p>
          </Card>
          <Card>
            <ShieldCheck className="h-5 w-5 text-primary" aria-hidden="true" />
            <h2 className="mt-3 text-base font-semibold text-navy">Audited financial actions</h2>
            <p className="mt-1.5 text-sm text-muted">
              Authentication, approvals, and role changes are recorded for full accountability.
            </p>
          </Card>
        </div>
      </section>
    </main>
  );
}
