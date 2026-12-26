# PayFlow

Multi-Tenant SaaS Payroll Management Platform designed for Nigerian businesses.

## Tech Stack

- **Backend**: NestJS (`apps/api`), TypeScript, Prisma ORM, PostgreSQL, Swagger/OpenAPI
- **Frontend**: Next.js App Router (`apps/web`), React, TypeScript, Tailwind CSS v4
- **Tooling**: npm workspaces, ESLint, Prettier, Jest, Docker Compose (PostgreSQL + Redis)

## Folder Structure

```text
PayFlow/
├── apps/
│   ├── api/                 # NestJS backend API
│   │   ├── prisma/          # Prisma schema & migrations
│   │   └── src/
│   │       ├── common/      # Shared loggers, guards, interceptors
│   │       ├── config/      # Environment validation
│   │       ├── health/      # Health check endpoint
│   │       └── prisma/      # Prisma client service & module
│   └── web/                 # Next.js frontend
│       └── src/
│           └── app/         # App Router pages & layouts
├── docker-compose.yml       # Local PostgreSQL 16 & Redis 7 services
├── package.json             # Workspace scripts
└── PayFlow_PRD_v3.pdf       # Product Requirements Document
```

## Local Setup

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Environment Variables

- Copy `apps/api/.env.example` to `apps/api/.env` and update `DATABASE_URL` if needed.
- Copy `apps/web/.env.example` to `apps/web/.env.local`.

### 3. Start PostgreSQL & Redis (Optional via Docker)

```bash
docker compose up -d
```

Or point `DATABASE_URL` in `apps/api/.env` to your local/managed PostgreSQL instance.

### 4. Generate Prisma Client & Run Migrations

```bash
npm run prisma:generate --workspace=apps/api
npm run prisma:migrate --workspace=apps/api
```

### 5. Run Development Servers

```bash
# Terminal 1 — Backend API (http://localhost:4000/api/v1, Swagger: http://localhost:4000/api/docs)
npm run dev:api

# Terminal 2 — Frontend Web (http://localhost:3000)
npm run dev:web
```

## Scripts

- `npm run build` — Build both backend and frontend
- `npm run lint` — Run ESLint across workspaces
- `npm run format` — Format code with Prettier
- `npm run test:api` — Run backend unit tests

## Coding Standards

- TypeScript strict mode enabled in both apps.
- All backend endpoints must be documented with Swagger decorators and validated with `class-validator` DTOs.
- All database schema changes must use version-controlled Prisma migrations.
- Permission and tenant-isolation checks must be enforced on the backend.
