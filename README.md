# SupplySphere

A modular supply-chain and manufacturing operations platform starter, designed around the Orion LMS 15-assessment brief.

## Included
- Next.js App Router + TypeScript + Tailwind dashboard with procurement, inventory, production, quality and dispatch views.
- Express + TypeScript API with JWT authentication, RBAC middleware, Zod validation, health/readiness, suppliers, purchase orders, inventory, BOMs, work orders, quality inspections and dispatch routes.
- PostgreSQL + Prisma data model and seed script.
- FastAPI planning/analytics service with MRP calculation, shortage report, supplier scorecard and production yield endpoints.
- Redis service in Docker Compose; worker service placeholder and integration sandbox adapters.
- OpenAPI starter specification, Postman collection, tests and GitHub Actions workflow.
- Docker Compose for local development.

## Important status note
This package is a runnable development foundation with representative end-to-end workflows. It is **not evidence that all 15 assessments are fully production-complete**. External supplier/shipping integrations are sandbox adapters; barcode/QR scanning is a browser UI stub; deployment, backup/restore, monitoring, protected-branch governance and complete E2E/security coverage require environment-specific configuration and verification. Review `docs/ASSESSMENT-STATUS.md`.

## Quick start
1. Install Docker Desktop and Git.
2. Copy `.env.example` to `.env` and replace development secrets.
3. Run:
   ```bash
   docker compose up --build
   ```
4. Open:
   - Web: http://localhost:3000
   - API: http://localhost:4000
   - API health: http://localhost:4000/health
   - API readiness: http://localhost:4000/ready
   - Planning/analytics: http://localhost:8001/docs

## Demo account
The seed script creates `admin@supplysphere.local` with password `ChangeMe123!` for local demonstration only. Change it before any shared or deployed use.

## Local development without Docker
- API: `cd apps/api && npm install && npx prisma generate && npx prisma db push && npm run seed && npm run dev`
- Web: `cd apps/web && npm install && npm run dev`
- Planning service: `cd services/planning && python -m venv .venv`; activate it, install `requirements.txt`, then `uvicorn app.main:app --reload --port 8001`.

## Project structure
```text
apps/web             Next.js dashboard
apps/api             Express business API and Prisma
services/planning    FastAPI MRP and operations analytics
docs                 architecture, API and assessment notes
infra                deployment and operations notes
```

## Security
Never use the included demo credentials in production. Configure HTTPS, secret management, private database networking, backups, log redaction, rate limits, refresh-token revocation, and resource-level authorization before production.
