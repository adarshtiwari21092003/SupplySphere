# Incident response runbook

1. Record incident time, environment, affected plant/warehouse and request/correlation IDs.
2. Preserve logs and relevant database snapshots before changing records.
3. Check API readiness, PostgreSQL availability, Redis health and planning service health.
4. Reconcile stock ledger movements against item balances; do not silently overwrite the ledger.
5. Pause affected dispatch or reservation actions if inventory integrity is uncertain.
6. Identify root cause, implement a minimal fix, add a regression test and review transaction/idempotency behavior.
7. Re-run API, integration and workflow tests; document recovery and follow-up controls.
