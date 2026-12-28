# PayFlow

Multi-Tenant SaaS Payroll Management Platform designed for Nigerian businesses.

Built strictly following **PayFlow PRD v3.0** (`PayFlow_PRD_v3.pdf`) and **UI/UX Design & Frontend Implementation Guidelines v1.0** (`PayFlow_UI_UX_Design_and_Frontend_Implementation_Guidelines.pdf`).

## Tech Stack

- **Backend**: NestJS (`apps/api`), TypeScript, Prisma ORM, PostgreSQL, PDFKit, Swagger/OpenAPI
- **Frontend**: Next.js App Router (`apps/web`), React 19, TypeScript, Tailwind CSS v4, Framer Motion, Lucide React, React Hook Form + Zod
- **Tooling**: npm workspaces, ESLint 9, Prettier, Jest, Docker / Docker Compose, GitHub Actions CI

## Completed Roadmap (Iterations 1–12)

| Iteration | Deliverable | Status |
| --- | --- | --- |
| 1 | Project foundation, monorepo, Prisma, Swagger, linting | Complete |
| 2 | Authentication, HttpOnly cookie sessions, RBAC, invitations, design system | Complete |
| 3 | Organisation management, logo upload, multi-tenant isolation, AppShell | Complete |
| 4 | Departments, positions, employees, AES-256-GCM encrypted bank accounts | Complete |
| 5 | Effective-dated salary structures, payroll periods, statutory rule versions | Complete |
| 6 | Pure payroll calculation engine (progressive PAYE, pension, rounding) | Complete |
| 7 | Payroll processing, pre-submission adjustments, submission & cancellation | Complete |
| 8 | Payroll approval workflow with BR-09 separation of duties & history | Complete |
| 9 | Payment provider adapter, sandbox transfers, HMAC webhooks, reconciliation | Complete |
| 10 | PDF payslips (PDFKit) and employee self-service dashboard (`/my-payslips`) | Complete |
| 11 | Reports, CSV export, attendance, leave requests, notifications, audit logs | Complete |
| 12 | Production Dockerfiles, CI workflow, deployment & security review docs | Complete |

## Folder Structure

```text
PayFlow/
├── .github/workflows/ci.yml # CI: install, prisma generate, lint, test, build
├── apps/
│   ├── api/                 # NestJS backend API
│   │   ├── Dockerfile
│   │   ├── prisma/          # Prisma schema & migrations
│   │   └── src/
│   │       ├── attendance/  # Attendance & leave requests
│   │       ├── audit/       # Append-only audit logs service & controller
│   │       ├── auth/        # Auth, sessions, invitations, JWT & RBAC guards
│   │       ├── common/      # Structured logger & AES-256-GCM EncryptionService
│   │       ├── config/      # Environment validation
│   │       ├── departments/ # Departments & positions
│   │       ├── employees/   # Employee records & encrypted bank accounts
│   │       ├── health/      # API & database health check
│   │       ├── notifications/ # Dev mailer & in-app notifications
│   │       ├── organisations/ # Tenant profile, settings, logo upload
│   │       ├── payments/    # Payment batches, sandbox adapter, webhooks, reconciliation
│   │       ├── payroll/     # Calculation engine, processing & approvals
│   │       ├── payslips/    # PDFKit payslip generator & self-service
│   │       ├── prisma/      # Prisma client lifecycle
│   │       ├── reports/     # Dashboard metrics, monthly/dept reports, CSV export
│   │       └── users/       # Tenant-scoped user management
│   └── web/                 # Next.js frontend
│       ├── Dockerfile
│       └── src/
│           ├── app/         # Public auth pages + role-aware dashboard routes
│           ├── components/  # Shared UI primitives & responsive AppShell
│           ├── lib/         # Typed cookie API client, formatters, helpers
│           └── types/       # Shared TypeScript models
├── docs/
│   ├── DEPLOYMENT.md        # Production deployment & smoke-test checklist
│   └── SECURITY_REVIEW.md   # Security controls & pre-production hardening guide
├── docker-compose.yml       # Local PostgreSQL 16 & Redis 7 services
└── package.json             # Workspace scripts
```

## Roles (RBAC)

- `SUPER_ADMIN` — Platform-level administration (future scope screens)
- `ORGANISATION_OWNER` — Full tenant administration, settings, team, payroll, approvals, payments, reports, audit logs
- `COMPANY_ADMIN` — Tenant administration, team, employees, payroll, approvals, payments, reports, audit logs
- `HR_OFFICER` — Employees, departments, positions, bank details, attendance, leave
- `PAYROLL_OFFICER` — Salaries, statutory rules, payroll calculation/processing, payment initiation, reports
- `MANAGER_APPROVER` — Payroll review, approval/rejection (cannot approve own prepared payroll), leave review, reports
- `EMPLOYEE` — Self-service profile, salary, PDF payslips, payment history, leave requests, notifications

## Local Setup

1. **Install dependencies**:
   ```cmd
   npm install
   ```
2. **Configure environment**:
   - Copy `apps/api/.env.example` to `apps/api/.env` and set `DATABASE_URL` (Neon, Supabase, Docker Postgres, or local Postgres) plus secrets.
   - Copy `apps/web/.env.example` to `apps/web/.env.local`.
3. **Generate Prisma client & run migrations**:
   ```cmd
   npm run prisma:generate --workspace=apps/api
   npm run prisma:migrate --workspace=apps/api
   ```
4. **Run dev servers** (in separate terminals):
   ```cmd
   npm run dev:api
   npm run dev:web
   ```
   - API: `http://localhost:4000/api/v1`
   - Swagger (dev only): `http://localhost:4000/api/docs`
   - Web: `http://localhost:3000`

## Verification Commands

```cmd
npm run build
npm run test:api
npm run lint
```

## Documentation

- [Deployment Guide](docs/DEPLOYMENT.md)
- [Security Review Checklist](docs/SECURITY_REVIEW.md)

> **Important:** Live payment transfers are disabled by default. Only `SANDBOX` mode is enabled in code until business verification, security review, and provider approval are complete. Always review statutory tax and pension rules against current applicable Nigerian laws before running live payroll.
