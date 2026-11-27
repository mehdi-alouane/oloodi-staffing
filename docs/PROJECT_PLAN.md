# Project plan

## Goal

A staffing manager fills a shift by inviting workers. Workers accept, decline or cancel, then
check in and out on the day. **Everyone sees every change immediately, without refreshing.**

Success criteria:

1. A shift is never booked beyond its capacity, even under simultaneous accepts.
2. A change made by one person appears on every open screen within about a second.
3. A client that loses its connection catches up on everything it missed.
4. The manager sees live statistics: fill rate, pending replies, attendance, late arrivals.
5. One command runs the whole stack; the README gets a reviewer from clone to demo in minutes.

## Scope

**In scope**
- Manager dashboard: shift details, live stats, worker list, invite, invite all, re-invite, withdraw/remove, activity feed.
- Worker view: invitation, accept/decline, cancel, check in/out; live "positions left".
- REST API with validation, consistent errors and transactional business rules.
- Real-time updates over SSE with persisted events and replay on reconnect.
- Unit, integration and two-browser end-to-end tests.
- Docker Compose for the database and the full stack.

**Out of scope** (documented as next steps in [ARCHITECTURE.md](ARCHITECTURE.md#what-id-do-next-in-production))
- Authentication. A worker picker stands in for login.
- Creating and editing shifts and workers (seeded instead).
- Multi-tenancy, notifications, payroll.

## Stack

| Concern | Choice | Why |
| --- | --- | --- |
| Frontend | Next.js 16 (App Router), React 19 | Server-rendered first paint, Client Components for interaction |
| UI | Tailwind CSS 4, shadcn/ui | Accessible primitives, consistent design tokens |
| Server state | TanStack Query | Cache, invalidation and request de-duplication |
| Backend | Node.js + Express 5 | Separate service with a clear REST contract; async errors handled natively |
| Database | PostgreSQL 17 | Transactions, row locks, LISTEN/NOTIFY, SQL aggregation |
| ORM | Prisma 7 (`@prisma/adapter-pg`) | Typed queries and migrations; raw SQL where Postgres features matter |
| Validation | Zod 4 | One schema for runtime checks and types |
| Real-time | Server-Sent Events | One-way updates, auto-reconnect, `Last-Event-ID` |
| Tests | Vitest, Supertest, Playwright | Fast unit tests, real-database integration tests, multi-browser E2E |
| Delivery | Docker Compose, npm workspaces | Reproducible, single-command setup |

## Milestones

| # | Milestone | Deliverables | Status |
| - | --- | --- | --- |
| 1 | Foundations | Monorepo (npm workspaces), Docker Postgres, env config | ✅ |
| 2 | Data model | Prisma schema, migration with CHECK constraints, seed via services | ✅ |
| 3 | Domain | State machine, time/actor rules, stats in `packages/shared` + unit tests | ✅ |
| 4 | REST API | Express routes, Zod validation, error middleware, row-locked transactions | ✅ |
| 5 | Real-time | Event log, LISTEN/NOTIFY broker, SSE with replay, heartbeat | ✅ |
| 6 | Manager dashboard | Stats grid, worker list with actions, activity feed, live indicator | ✅ |
| 7 | Worker interface | Invitation flow, accept/decline/cancel, check-in/out, mobile layout | ✅ |
| 8 | Testing | 22 domain + 24 API (incl. concurrency and SSE) + 5 E2E tests | ✅ |
| 9 | Delivery | Dockerfiles, full-stack Compose, README, docs, screenshots | ✅ |

## Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| Two workers take the last slot at once | Shift row lock (`FOR UPDATE`) around check and update; tested with 8 parallel accepts |
| Client misses events while disconnected | Persisted event log, `Last-Event-ID` replay, snapshot refetch on reconnect; tested in E2E |
| Out-of-order event delivery | Event ids assigned under the shift lock, so id order equals commit order |
| Notifying about rolled-back changes | `pg_notify` inside the transaction is delivered only on commit; tested |
| Proxies buffering or killing SSE | `X-Accel-Buffering: no`, `no-transform`, 15 s heartbeats, no server request timeout |
| Hydration mismatch on dates and "late" badges | Fixed display time zone; client clock starts from the server's time |
| Test data leaking into dev data | Separate `oloodi_test` database; E2E runs on separate ports |

## Assumptions

These were chosen in the absence of explicit requirements, and are easy to change in
`packages/shared/src/rules.ts`:

- Check-in opens 60 minutes before the start.
- A worker is "late" 15 minutes after the start.
- Workers may cancel until the shift starts; afterwards only the manager can.
- Declined or cancelled workers can be re-invited.
- Accepting is first come, first served. The manager may invite more people than there are slots.
