# Glairen backend architecture (v10 foundation)

## Decision
Start as a **modular monolith**: one deployable API, strict domain boundaries, one PostgreSQL database, and Redis for ephemeral/cache/queue workloads. Split services only when measured scale, team ownership, or independent deployment needs justify it.

## Selected stack
- Node.js 22 LTS + TypeScript
- NestJS 11 API (modular structure, validation, dependency injection)
- PostgreSQL 16 + pgvector
- Redis 7; BullMQ is reserved for background jobs
- Docker Compose for local infrastructure
- Cloudflare Workers remains an edge gateway/deployment integration, not the source of truth for accounts or billing
- S3-compatible object storage for future user files; not provisioned in this foundation

## Domain modules
1. Identity & Access — registration, verified email, sessions, recovery, roles
2. AI Orchestrator — provider adapters, model routing, streaming, retries, policy checks
3. Memory Engine — user-owned memory, embeddings, retrieval, deletion lifecycle
4. Agent Engine — task execution and tool permissions
5. Data Engine — uploads, parsing, indexing, export
6. Usage & Billing — server-side metering, quotas, plans and audit trail
7. Admin & Monitoring — health, metrics, audit and operational controls
8. Security Layer — rate limits, validation, secrets, origin policy and abuse controls

## Data ownership and safety
- Provider secrets stay in server-side environment/secret storage; never ship them in browser bundles.
- Passwords must be hashed with Argon2id before any account endpoint is enabled.
- Store refresh-token hashes, rotate refresh tokens, and revoke sessions on logout/password change.
- Every user-owned query must be scoped by authenticated user ID.
- Usage and quotas must be calculated server-side; never trust browser counters.
- Do not log prompts, credentials, tokens, or uploaded private content by default.
- Add retention, export and deletion workflows before inviting public users.

## API conventions
- Versioned prefix: `/api/v1`
- Health: `GET /api/v1/health`
- JSON errors should be stable and must not leak stack traces or provider secrets.
- Validate and whitelist request DTO fields at the API boundary.

## Delivery sequence
A. Foundation (this package): app shell, config validation, CORS/security headers, global validation/throttling, health, schema and local infrastructure.
B. Identity: registration, verification, login, refresh rotation, logout, recovery, tests.
C. AI: server-side provider adapters and streaming; connect frontend only after auth and secret handling are complete.
D. Memory + data: file pipeline, embeddings, retrieval, user data controls.
E. Usage + admin: quota enforcement, audit trail, monitoring and operational dashboards.
F. Edge/deployment: Cloudflare Worker, production secrets, domain, WAF/rate limits, CI/CD and backup/restore drills.

## Not implemented yet
This is an architecture foundation, not a production-ready public service. Authentication, AI routes, memory retrieval, queues, object storage, billing, observability exporters, and deployment are deliberately not exposed until their security and tests are implemented.
