# Architecture

```mermaid
flowchart LR
  Browser[Next.js UI] --> API[Express REST API]
  API --> DB[(PostgreSQL)]
  API --> Redis[(Redis)]
  API --> Planning[FastAPI Planning & Analytics]
  Planning --> DB
  API --> Supplier[Supplier Sandbox Adapter]
  API --> Carrier[Carrier Sandbox Adapter]
```

PostgreSQL is the system of record. Express owns transactional business writes. FastAPI owns bounded planning calculations and analytics computations. Redis is reserved for cache/job infrastructure; a production worker and retry/dead-letter policy must be added before relying on asynchronous processing.
