# Assessment status and evidence register

This starter repository is not a claim that all 15 assessments have been completed. Use this register to track implementation and evidence truthfully.

| # | Assessment | Included in this package | Still required for sign-off |
|---|---|---|---|
| 01 | Manufacturing frontend | Responsive operations dashboard and module navigation | Fully wired CRUD screens, accessibility review, browser E2E evidence |
| 02 | Manufacturing backend APIs | Auth, suppliers, items/stock adjustment, purchase orders, BOM, work orders, quality, dispatch endpoints | Goods receipt, material issue/reservation, lifecycle transitions, broader API tests |
| 03 | Supply chain database | Prisma schema for core domain entities | Migration history, constraints for all invariants, ER diagram, concurrency tests |
| 04 | Industrial authorization | JWT and role middleware | Plant/warehouse scope, supplier portal isolation, approval limits, audit review |
| 05 | Python MRP and planning | Net requirement calculation and shortage output | Reorder/capacity/forecast baseline, benchmark and richer tests |
| 06 | FastAPI operations analytics | Supplier scorecard and production yield demo endpoints | Inventory aging, fulfillment, downtime; real DB integration and tests |
| 07 | Production workflow engine | Work order and BOM foundations | Atomic reserve/release/consume/receipt/hold/release/dispatch state machine |
| 08 | Supply chain integrations | Sandbox-ready API structure documented | Supplier/shipping sandbox credentials, signed webhooks, QR scanner, validated CSV/EDI |
| 09 | Docker manufacturing stack | Web, API, planning, PostgreSQL and Redis compose services | Worker service, persistent evidence, resource limits, deployment parity |
| 10 | Git domain governance | Git repository-ready structure | CODEOWNERS, branch protection configured in GitHub, review evidence, release tags |
| 11 | Manufacturing CI/CD | GitHub Actions test/build workflow | Security scans, image publishing, staging deployment and approval gates |
| 12 | Inventory and production testing | FastAPI tests and API smoke tests | Concurrency, duplicate receipt, traceability and quality-hold regression suites |
| 13 | Manufacturing API documentation | OpenAPI starter and Postman collection | Complete schemas, examples, auth and error contracts for every endpoint |
| 14 | Manufacturing deployment | Docker local deployment | Cloud host, DNS/HTTPS, private DB, backup/restore drill, monitoring |
| 15 | Incident simulation | Incident runbook template | Execute incident scenarios, capture logs, root cause, fix and regression evidence |

## Demo data warning
The dashboard includes illustrative KPI and activity values. The API database seed data is local demo data. Do not present illustrative dashboard values as live production metrics.
