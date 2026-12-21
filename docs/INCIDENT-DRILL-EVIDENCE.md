# Incident Drill Evidence

- Date/time: 2026-12-22 04:44:40 +05:30
- Drill type: Read-only service availability verification
- Environment: Local Docker Compose
- Scope: Service status inspection
- Destructive actions: None

## Actual Docker Compose output

NAME                      IMAGE                   COMMAND                  SERVICE    CREATED             STATUS                       PORTS
supplysphere-api-1        supplysphere-api        "docker-entrypoint.sΓÇª"   api        28 minutes ago      Up 28 minutes                0.0.0.0:4000->4000/tcp, [::]:4000->4000/tcp
supplysphere-planning-1   supplysphere-planning   "uvicorn app.main:apΓÇª"   planning   About an hour ago   Up About an hour             0.0.0.0:8001->8001/tcp, [::]:8001->8001/tcp
supplysphere-postgres-1   postgres:16-alpine      "docker-entrypoint.sΓÇª"   postgres   About an hour ago   Up About an hour (healthy)   0.0.0.0:5432->5432/tcp, [::]:5432->5432/tcp
supplysphere-redis-1      redis:7-alpine          "docker-entrypoint.sΓÇª"   redis      About an hour ago   Up About an hour (healthy)   127.0.0.1:6385->6379/tcp
supplysphere-web-1        supplysphere-web        "docker-entrypoint.sΓÇª"   web        24 minutes ago      Up 24 minutes                0.0.0.0:3000->3000/tcp, [::]:3000->3000/tcp

## Result

Docker Compose command exit code: 0
