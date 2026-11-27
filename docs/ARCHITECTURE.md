# Architecture

## Overview

```mermaid
flowchart LR
  subgraph Browser
    M[Manager dashboard]
    W[Worker view]
  end

  subgraph Web["apps/web · Next.js 16"]
    RSC[Server Components<br/>initial render]
    CC[Client Components<br/>TanStack Query + EventSource]
  end

  subgraph API["apps/api · Express 5"]
    R[Routes + Zod validation]
    S[Services<br/>rules · transactions]
    B[Realtime broker<br/>LISTEN shift_events]
    SSE[SSE streams]
  end

  DB[(PostgreSQL 17<br/>Prisma 7)]
  SH[[packages/shared<br/>state machine · rules · types]]

  M & W --> CC
  RSC -- "REST (server-to-server)" --> R
  CC -- "REST: invite / accept / check in…" --> R
  CC -- "SSE: /events" --> SSE
  R --> S --> DB
  DB -- "NOTIFY on commit" --> B --> SSE
  SSE -- "read events with id > cursor" --> DB
  SH -.-> CC
  SH -.-> S
```

There are three workspaces:

| Workspace | Responsibility |
| --- | --- |
| `apps/api` | **The only thing that touches the database.** Express REST API, business rules, transactions, event log, SSE. |
| `apps/web` | The UI. Server Components fetch the first snapshot from the API; Client Components handle interaction and live updates. No database access, no API routes. |
| `packages/shared` | Pure TypeScript: the assignment state machine, time and actor rules, stat derivation, and the API's request/response types. Used by both apps, so the UI explains a disabled button with exactly the rule the server enforces. |

## Domain

```mermaid
stateDiagram-v2
  [*] --> invited: invite (manager)
  invited --> accepted: accept (worker, if a slot is free)
  invited --> declined: decline (worker)
  invited --> cancelled: cancel
  accepted --> cancelled: cancel
  accepted --> checked_in: check in (worker)
  checked_in --> checked_out: check out (worker)
  declined --> invited: re-invite
  cancelled --> invited: re-invite
```

The state machine (`packages/shared/src/state-machine.ts`) says what **can** happen.
The rules (`packages/shared/src/rules.ts`) say **who** can do it and **when**:

| Rule | Value |
| --- | --- |
| A slot is filled by | `accepted`, `checked_in`, `checked_out` |
| Check-in opens | 60 min before the start, closes at the end |
| Worker can cancel | until the shift starts (after that: ask the manager) |
| Manager can cancel | any time before the shift ends, while the worker is invited or accepted |
| Late | accepted, not checked in, 15 min after the start |

### Data model

| Table | Notes |
| --- | --- |
| `shifts` | `capacity > 0` and `ends_at > starts_at` enforced by CHECK constraints |
| `workers` | unique email |
| `shift_assignments` | one row per (shift, worker), `UNIQUE (shift_id, worker_id)`. Status plus a timestamp for each step, and a `version` counter |
| `shift_events` | append-only log; `bigserial id` doubles as the SSE event id |

## Decisions

### 1. Concurrency: lock the shift row

Every write to a shift's assignments starts with `SELECT … FROM shifts WHERE id = $1 FOR UPDATE`.
This serialises writers **per shift** (other shifts are unaffected), which buys two guarantees:

- **No overbooking.** The "count filled slots, then accept" check cannot race. The integration test
  fires 8 simultaneous accepts at a 2-slot shift and expects exactly 2 to succeed. With the lock
  removed, all 8 succeed, so the test catches the bug.
- **Event ids in commit order.** The event row is inserted while the lock is held, so for a given
  shift a higher id always means a later commit. That makes "send everything with `id > cursor`"
  a correct replay. Without the lock, a slow transaction could commit id 10 after id 11 was
  already delivered, and the client would never see 10.

A serialisable isolation level would also prevent overbooking, but it fails transactions under
contention and pushes retries onto the caller. A row lock simply queues them, and contention on a
single shift is low.

### 2. Real-time: event log + LISTEN/NOTIFY + SSE

```mermaid
sequenceDiagram
  participant Wk as Worker browser
  participant API
  participant PG as PostgreSQL
  participant Mg as Manager browser

  Mg->>API: GET /events?after=12 (SSE)
  API->>PG: LISTEN shift_events (one connection per process)
  Wk->>API: POST …/accept
  API->>PG: BEGIN · lock shift · update · INSERT event 13 · pg_notify · COMMIT
  PG-->>API: NOTIFY {shiftId, id: 13} (delivered only on commit)
  API->>PG: SELECT events WHERE id > 12
  API-->>Mg: id: 13 · data: {...}
  Mg->>API: GET /shifts/:id (TanStack Query refetch)
```

- **SSE rather than WebSockets.** Updates only flow server → client; client actions are plain REST
  calls. SSE runs over ordinary HTTP, reconnects on its own, and has resume built in (`Last-Event-ID`).
- **The notification is only a wake-up call.** It carries `{shiftId, id}`, never the data. Each stream
  keeps its own cursor and reads `id > cursor` from the table. Lost, duplicated or coalesced
  notifications are therefore harmless.
- **Gap-free start.** A stream subscribes first, then replays from its cursor. All reads run on one
  promise chain per connection, so events are sent exactly once and in order.
- **No phantom events.** `pg_notify` is transactional. A rolled-back accept (e.g. `SHIFT_FULL`) never
  notifies anyone. There is an integration test for this.
- **Horizontal scaling.** Because fan-out goes through Postgres, several API instances behind a
  load balancer all see every event. No Redis is needed at this scale.

### 3. Client state: snapshot + invalidate

The page is server-rendered from a snapshot that includes `lastEventId`. The client opens
`EventSource(/events?after=lastEventId)`. On each event it invalidates the TanStack Query cache, and
the snapshot is refetched.

Re-fetching instead of patching state from events keeps a single source of truth (the API's SQL
aggregation). It costs one small GET per change, which is negligible for a dashboard. The events
themselves drive UI touches such as row highlights and worker toasts.

The snapshot is read in a `REPEATABLE READ` transaction, so its stats, roster and `lastEventId`
always describe the same moment.

**Reconnection, layer by layer:**
1. The browser's `EventSource` retries after `retry: 3000` and sends `Last-Event-ID`; the server replays the gap.
2. If the browser gives up (non-200, e.g. the API was down), the hook reopens the stream from the last id it saw.
3. After any outage the hook also refetches the snapshot, as a belt-and-braces resync.
4. The listener connection between API and Postgres reconnects with backoff, then wakes every stream to catch up.

The E2E suite cuts every live connection, changes data while the manager is disconnected, and
asserts the dashboard catches up.

### 4. Validation and errors

Zod validates params and bodies at the edge. Services throw `DomainError(code)`, and one Express
middleware maps errors to `{error: {code, message}}` with the right status (see [API.md](API.md)).
Controllers have no try/catch, since Express 5 forwards rejected promises.

### 5. Next.js 16 specifics

- Cache Components is on (the 16.x default). Pages render a static shell and stream the live part
  inside `<Suspense>`. Data loaders call `connection()` so nothing live is prerendered at build time.
- `export const runtime = "nodejs"` is **not** used. With Cache Components it is rejected, and Node.js
  is already the default runtime.
- `output: "standalone"` produces a self-contained server for the Docker image.
- Dates are formatted in `America/Toronto` on both server and client, and the client clock starts
  from the server's `serverTime`, so hydration never mismatches.

## Testing strategy

| Layer | Tool | What it proves |
| --- | --- | --- |
| Domain (`packages/shared`) | Vitest | Every (status × action) pair, the time windows, late detection, stat maths |
| HTTP contract (`apps/api/test/unit`) | Vitest + Supertest | Validation, error shapes, CORS. No database needed |
| Services + SQL (`apps/api/test/integration`) | Vitest + real Postgres | Full lifecycle, overbooking race, cancellation frees a slot, time windows, ownership, late stats, SSE live delivery, `Last-Event-ID` replay, no events from rolled-back transactions |
| Whole system (`tests/e2e`) | Playwright, two browser contexts | Worker actions appear on the manager dashboard without reload (and vice versa), last-slot race seen by the loser, recovery after a dropped connection |

## What I'd do next in production

- **Authentication.** Managers and workers sign in; the acting worker comes from the session, not the body.
- **Multi-tenancy.** Agencies, sites, and per-tenant authorisation on every query.
- **Event retention.** Archive `shift_events` after a shift ends. Replay needs only recent history.
- **Notifications.** SMS or push for invitations, driven off the same event log (outbox pattern).
- **Observability.** Expose connected SSE clients and notify-to-delivery latency as metrics.
