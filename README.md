# Oloodi Staffing

Real-time shift staffing. A manager invites workers to a shift; workers accept, decline,
cancel, check in and check out. **Every screen updates live, with no refresh.**

![Manager dashboard](docs/screenshots/manager-dashboard.png)

![Shifts overview](docs/screenshots/shifts.png)

| Worker: who are you? | Worker: invitation | Worker: confirmed |
| --- | --- | --- |
| <img src="docs/screenshots/worker-picker.png" width="260" alt="Worker picker"> | <img src="docs/screenshots/worker-invited.png" width="260" alt="Worker invitation"> | <img src="docs/screenshots/worker-confirmed.png" width="260" alt="Worker confirmed"> |

## Highlights

- **Separate backend and frontend.** An Express 5 REST API owns the database; the Next.js 16 app only calls it.
- **Never overbooks.** Every change locks the shift row, so 8 simultaneous accepts on 2 slots give exactly 2 bookings (tested).
- **Live updates over SSE**, fed by a persisted event log and PostgreSQL `LISTEN/NOTIFY`.
- **Recovers from dropped connections.** On reconnect, the server replays missed events from `Last-Event-ID`.
- **One set of rules on both sides.** The state machine and time rules live in `packages/shared`, so the UI explains a disabled button with the exact rule the API enforces.
- **51 tests:** domain unit tests, API integration tests against real Postgres, and two-browser Playwright E2E.

## Quick start

### Option A: everything in Docker

```bash
docker compose --profile app up --build
```

Then open:
- Web: <http://localhost:3000>
- API: <http://localhost:4000/health>

Migrations and demo data are applied automatically.

### Option B: local development (hot reload)

Requirements: **Node.js 22+** and **Docker**.

```bash
cp .env.example .env
npm install
npm run db:up        # PostgreSQL on localhost:5433 (+ an oloodi_test database)
npm run db:setup     # apply migrations and seed demo data
npm run dev          # API on :4000 and web on :3000
```

### Try the live sync

1. Open the **manager dashboard**: <http://localhost:3000/manager/shifts/3f9c2a7e-6b1d-4e8a-9c5f-2d7b8e4a1c06>
2. In another window (or on your phone), open **Sofia's worker view** from the ↗ icon in her row,
   or go to <http://localhost:3000/worker/shifts/3f9c2a7e-6b1d-4e8a-9c5f-2d7b8e4a1c06?worker=33333333-3333-4333-8333-333333333333>
3. Accept the shift as Sofia, then check in. The dashboard row, stats and activity feed update instantly.
4. Invite Karim from the dashboard while his worker view is open. His invitation appears without a reload.
   **Invite all** invites everyone not yet invited in one go; people who declined are left alone.

The demo shift starts 30 minutes after seeding, so check-in is already open.
Run `npm run db:seed` any time to reset the data.

## Project structure

```
oloodi-staffing/
├── apps/
│   ├── api/                    Express 5 + Prisma 7 REST API
│   │   ├── prisma/             schema, migrations, seed
│   │   ├── src/
│   │   │   ├── config/         env validation (Zod)
│   │   │   ├── lib/            prisma client, logger, mappers
│   │   │   ├── middleware/     error → JSON mapping
│   │   │   └── modules/
│   │   │       ├── shifts/       routes + snapshot service (SQL aggregation)
│   │   │       ├── assignments/  routes + transactional state changes
│   │   │       └── events/       event log, LISTEN/NOTIFY broker, SSE
│   │   └── test/               unit (HTTP contract) + integration (real Postgres)
│   └── web/                    Next.js 16 frontend
│       └── src/
│           ├── app/            pages: /, /manager/shifts/[id], /worker/shifts/[id]
│           ├── components/     dashboard/, worker/, shared/, ui/ (shadcn)
│           ├── features/shifts api client + TanStack Query/SSE hooks
│           └── lib/api/        server-side fetchers for Server Components
├── packages/shared/            state machine, rules, stats, API types (+ unit tests)
├── tests/e2e/                  Playwright: two-browser live-sync scenarios
├── docs/                       PROJECT_PLAN · ARCHITECTURE · API · screenshots
├── Dockerfile                  targets: migrate · api · web
└── docker-compose.yml          db (always) · migrate, api, web (profile "app")
```

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | API (`tsx watch`) and web (`next dev`) together |
| `npm run dev:api` / `npm run dev:web` | One side only |
| `npm run db:up` | Start PostgreSQL in Docker |
| `npm run db:setup` | `prisma migrate deploy` + seed |
| `npm run db:seed` | Reset the demo data |
| `npm test` | Domain unit tests + API unit and integration tests |
| `npm run test:e2e` | Playwright E2E (starts its own API and web on :4100/:3100 against the test DB) |
| `npm run typecheck` / `npm run lint` | All workspaces |
| `npm run build` | Production builds of API (tsup) and web (Next standalone) |

First E2E run: `npx playwright install chromium`.

## Configuration

All variables live in one root `.env` (see [`.env.example`](.env.example)).

| Variable | Used by | Default |
| --- | --- | --- |
| `DATABASE_URL` | API | `postgres://oloodi:oloodi@localhost:5433/oloodi` |
| `TEST_DATABASE_URL` | tests | `…/oloodi_test` |
| `PORT` | API | `4000` |
| `CORS_ORIGIN` | API | `http://localhost:3000` (comma-separated list) |
| `API_URL` | web (server) | `http://localhost:4000`. In Docker: `http://api:4000` |
| `NEXT_PUBLIC_API_URL` | web (browser) | `http://localhost:4000`. Baked in at build time |

## API at a glance

| Method | Path | |
| --- | --- | --- |
| `GET` | `/api/shifts` | List shifts with fill counts |
| `GET` | `/api/shifts/:shiftId` | Snapshot: shift, stats, roster, recent events, `lastEventId` |
| `GET` | `/api/shifts/:shiftId/events` | **SSE** live stream (`Last-Event-ID` / `?after=`) |
| `POST` | `/api/shifts/:shiftId/assignments` | Invite a worker |
| `POST` | `/api/shifts/:shiftId/assignments/invite-all` | Invite every worker not yet invited (one transaction) |
| `POST` | `/api/shifts/:shiftId/assignments/:id/{accept,decline,cancel,check-in,check-out}` | Transitions |

Full reference with payloads and error codes: **[docs/API.md](docs/API.md)**.

## How it works

The full write-up is in **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)**, with diagrams. In short:

1. **Write path.** Inside one transaction, the API locks the shift row (`SELECT … FOR UPDATE`),
   validates the transition, updates the assignment, appends a `shift_events` row and calls `pg_notify`.
2. **Fan-out.** One `LISTEN` connection per API process wakes the open SSE streams for that shift.
   Each stream sends rows with `id > cursor`. The notification is only a wake-up call; the table
   is the source of truth.
3. **Client.** The page is server-rendered from a snapshot that carries `lastEventId`. The browser
   subscribes from that id, and each event triggers a TanStack Query refetch of the snapshot.
4. **Reconnect.** `EventSource` resends `Last-Event-ID` and the server replays the gap. If the
   browser gives up, the hook reopens from the last id it saw and resyncs the snapshot.

Planning, scope, milestones and risks: **[docs/PROJECT_PLAN.md](docs/PROJECT_PLAN.md)**.

## Business rules

| | |
| --- | --- |
| Statuses | `invited → accepted → checked_in → checked_out`, plus `declined` and `cancelled` |
| Capacity | `accepted`, `checked_in` and `checked_out` fill a slot; accepting a full shift returns `409 SHIFT_FULL` |
| Check-in window | from 60 min before the start until the end |
| Cancellation | worker: until the start · manager: until the end |
| Late | confirmed but not checked in 15 min after the start |
| Re-invite | allowed after a decline or cancellation (one by one; **Invite all** skips these workers) |

## Testing

```bash
npm run db:up
npm test           # 46 tests: 22 domain + 6 HTTP contract + 18 integration
npm run test:e2e   # 5 Playwright scenarios with two browser contexts
```

Highlights:
- **Concurrency.** 8 parallel accepts on a 2-slot shift end with exactly 2 bookings. With the row
  lock removed, this test fails (all 8 get booked).
- **SSE.** Live delivery, `Last-Event-ID` replay in order, and no events from rolled-back transactions.
- **E2E.** Worker ↔ manager live sync both ways; the losing worker sees the shift fill up; the dashboard
  catches up after every live connection is cut. This uses a test-only `/__test__/drop-streams`
  route, enabled only by `ENABLE_TEST_ROUTES=true`.

## Known limitations

- No authentication. Worker identity is chosen on screen and sent as `workerId`.
- Shifts and workers are seeded; there is no create or edit UI.
- Times are displayed in `America/Toronto` (the demo venue's time zone).
