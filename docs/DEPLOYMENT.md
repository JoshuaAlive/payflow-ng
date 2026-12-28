# PayFlow Deployment Guide

This guide covers deploying PayFlow (`apps/api` + `apps/web`) to production safely.

## 1. Required Environment Variables

### Backend (`apps/api`)

| Variable | Required | Description |
| --- | --- | --- |
| `NODE_ENV` | Yes | Set to `production` |
| `PORT` | No | Defaults to `4000` |
| `DATABASE_URL` | Yes | Managed PostgreSQL connection string (SSL enabled) |
| `CORS_ORIGIN` | Yes | Exact allowed frontend origin(s), comma-separated (no trailing slash) |
| `FRONTEND_URL` | Yes | Public URL used in verification, reset, and invitation links |
| `JWT_ACCESS_SECRET` | Yes | Random secret (≥ 32 chars) |
| `JWT_REFRESH_SECRET` | Yes | Separate random secret (≥ 32 chars) |
| `BANK_ENCRYPTION_KEY` | Yes | Dedicated encryption secret (≥ 32 chars) for AES-256-GCM bank details |
| `PAYMENT_WEBHOOK_SECRET` | Yes | Secret used to verify HMAC-SHA256 payment provider webhooks |

### Frontend (`apps/web`)

| Variable | Required | Description |
| --- | --- | --- |
| `NEXT_PUBLIC_API_URL` | Yes | Public backend API base URL, e.g. `https://api.example.com/api/v1` |

## 2. Database & Migrations

1. Provision a managed PostgreSQL 16 database (e.g., Neon, Supabase, RDS) with automated daily backups and point-in-time recovery.
2. Run migrations before traffic switches:
   ```bash
   npm run prisma:migrate:deploy --workspace=apps/api
   ```
3. Verify connectivity using `GET /api/v1/health`.

## 3. Container Builds

```bash
# Backend API
docker build -f apps/api/Dockerfile -t payflow-api:latest .

# Frontend Web
docker build -f apps/web/Dockerfile \
  --build-arg NEXT_PUBLIC_API_URL=https://api.example.com/api/v1 \
  -t payflow-web:latest .
```

## 4. Production Smoke Test Checklist

1. `GET /api/v1/health` returns `{ "status": "ok", "dependencies": { "database": "up" } }`.
2. Swagger UI (`/api/docs`) is disabled when `NODE_ENV=production`.
3. Owner registration, email verification, sign-in (secure `HttpOnly` cookies over HTTPS), and sign-out succeed.
4. Tenant isolation check: User in Organisation A cannot read or modify Organisation B employees, payroll runs, or payments.
5. Separation of duties check: Payroll preparer cannot approve their own payroll run.
6. Statutory rules are reviewed against current Nigerian tax and pension laws before running live payroll.
7. PDF payslip download and CSV report export return accurate figures matching approved payroll items.

## 5. Before Enabling Live Payment Providers

- Complete business verification and sandbox certification with the chosen provider (Paystack, Flutterwave, or Monnify).
- Implement a dedicated adapter conforming to `PaymentProviderAdapter` (`apps/api/src/payments/providers/payment-provider.interface.ts`).
- Configure HTTPS webhook URL and provider webhook secret.
- Confirm reconciliation and retry policies with finance stakeholders.
