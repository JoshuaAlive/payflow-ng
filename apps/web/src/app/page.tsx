export default function HomePage() {
  const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';

  return (
    <main className="mx-auto flex min-h-screen max-w-4xl flex-col items-center justify-center px-6 py-16">
      <div className="w-full rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <span className="inline-flex items-center rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700">
          Iteration 1 · Foundation Ready
        </span>
        <h1 className="mt-4 text-3xl font-bold tracking-tight text-slate-900">
          PayFlow Payroll Management Platform
        </h1>
        <p className="mt-3 text-base text-slate-600">
          Multi-tenant SaaS payroll platform for Nigerian businesses — automated salary
          calculations, structured approvals, direct bank payouts, and employee self-service.
        </p>

        <div className="mt-8 grid gap-4 sm:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
            <h2 className="text-sm font-semibold text-slate-900">Frontend (Next.js + Tailwind)</h2>
            <p className="mt-1 text-sm text-slate-600">App Router configured with Tailwind CSS v4.</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
            <h2 className="text-sm font-semibold text-slate-900">Backend API (NestJS + Prisma)</h2>
            <p className="mt-1 text-sm text-slate-600">
              Configured at <code className="rounded bg-slate-200 px-1.5 py-0.5 text-xs">{apiUrl}</code>
            </p>
          </div>
        </div>
      </div>
    </main>
  );
}
