# PayFlow Security Review Checklist

Mapped against **PayFlow PRD v3.0** (Sections 8.1 & 11.4) and **UI/UX Guidelines v1.0** (Section 11).

## Implemented Controls

| Area | Control | Status |
| --- | --- | --- |
| Password storage | `bcryptjs` hashing (cost factor 12); raw passwords never logged or returned | Implemented |
| Session security | `HttpOnly`, `SameSite=Lax`, `Secure` (in production) cookies; server-side `Session` table with SHA-256 hashed refresh tokens and instant revocation on logout/suspension/password reset | Implemented |
| Token storage (FE) | Zero access/refresh tokens stored in `localStorage` | Implemented |
| Tenant isolation (BR-01) | Every query and mutation scopes by `actor.organisationId` derived from the verified server session | Implemented |
| RBAC | Global `JwtAuthGuard` + `RolesGuard` enforce role permissions on the backend (UI hiding is convenience only) | Implemented |
| Separation of duties (BR-09) | `approveRun` and `rejectRun` strictly reject `run.preparedById === actor.id` | Implemented |
| Bank data protection (BR-16) | AES-256-GCM authenticated encryption at rest (`EncryptionService`); masked (`••••••1234`) by default; audited reveal endpoint restricted to Owner/Admin/Payroll Officer | Implemented |
| Never collect prohibited secrets | Validation collects only bank name, bank code, account name, and 10-digit account number (never PIN/OTP/passwords) | Implemented |
| Payment safety (BR-08, BR-11–14) | Approved runs only; unique `paymentReference` and `idempotencyKey`; `SUCCESSFUL` transfers cannot be retried; `REQUIRES_INVESTIGATION` blocks blind retries; HMAC-SHA256 webhook signature verification (`timingSafeEqual`) | Implemented |
| Payslip ownership (BR-15) | Self-service endpoints scope strictly to the signed-in employee and approved/paid payroll runs | Implemented |
| Audit logging (BR-17) | Append-only `AuditLog` table records auth, user status/role, organisation, employee, bank reveal, salary, payroll, approval, payment, and leave actions | Implemented |
| Input validation & headers | Global `ValidationPipe` (`whitelist`, `forbidNonWhitelisted`, `transform`), `helmet()`, and explicit CORS origin allowlist | Implemented |
| Upload safety | Logo uploads restricted to PNG/JPEG/WEBP ≤ 2 MB with UUID filenames and path-traversal regex guard | Implemented |

## Recommended Pre-Production Hardening

- **Rate limiting**: Add `@nestjs/throttler` (or API gateway/Cloudflare rate limits) on `/auth/login`, `/auth/forgot-password`, `/auth/register`, and webhook routes.
- **Transactional email**: Replace development console logging in `MailService` with a verified SMTP/API provider (e.g. Resend, Postmark, or SES).
- **Document storage**: Move logo uploads from local disk (`uploads/logos`) to encrypted object storage (S3/R2/GCS) for horizontally scaled deployments.
- **Key rotation**: Store `BANK_ENCRYPTION_KEY`, JWT secrets, and webhook secrets in a managed secrets manager (not committed `.env` files).
- **End-to-end tests**: Add Playwright smoke tests for auth, payroll approval, and mobile responsive views before public launch.
