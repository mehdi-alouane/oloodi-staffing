# API reference

Base URL: `http://localhost:4000` (set `PORT` to change it).
All bodies are JSON. All errors share one shape.

```json
{ "error": { "code": "SHIFT_FULL", "message": "Sorry, all positions on this shift have been filled." } }
```

| HTTP | `code`               | When                                                                |
| ---- | -------------------- | ------------------------------------------------------------------- |
| 400  | `VALIDATION_ERROR`   | Bad id, missing field. `issues` holds the Zod details.              |
| 400  | `INVALID_JSON`       | Body is not valid JSON.                                             |
| 403  | `FORBIDDEN`          | Wrong actor (e.g. a worker acting on someone else's assignment).    |
| 404  | `NOT_FOUND`          | Unknown shift, worker, assignment or route.                         |
| 409  | `INVALID_TRANSITION` | The assignment's current status does not allow this action.         |
| 409  | `SHIFT_FULL`         | Accepting would exceed the shift's capacity.                        |
| 422  | `OUTSIDE_WINDOW`     | Allowed in principle, but not at this time (e.g. check-in too early). |
| 500  | `INTERNAL`           | Unexpected error (logged server-side; details never leak).          |

> **Identity.** There is no authentication in this demo. Worker actions carry the
> acting `workerId` in the body, which the API checks against the assignment
> owner. In production this would come from the session instead.

---

## Health

### `GET /health`
`200 {"status":"ok"}` when the API can reach PostgreSQL.

## Shifts

### `GET /api/shifts`
All shifts, soonest first, with how many positions are filled.

```json
{ "shifts": [{ "id": "…", "title": "Evening fulfilment shift", "location": "…", "role": "Picker / packer",
               "startsAt": "2026-11-27T20:06:00.000Z", "endsAt": "…", "capacity": 3, "filled": 2 }] }
```

### `GET /api/shifts/:shiftId`
Everything a dashboard needs, read in one consistent database snapshot.

```jsonc
{
  "shift": { "id": "…", "title": "…", "capacity": 3, "startsAt": "…", "endsAt": "…", "location": "…", "role": "…" },
  "stats": {
    "capacity": 3, "filled": 2, "openSlots": 1, "fillRate": 0.67, "attendanceRate": 0.5,
    "invited": 1, "accepted": 1, "declined": 1, "cancelled": 0, "checkedIn": 1, "checkedOut": 0, "late": 0
  },
  "roster": [
    { "worker": { "id": "…", "name": "Amina Diallo", "email": "…" },
      "assignment": { "id": "…", "status": "accepted", "invitedAt": "…", "respondedAt": "…",
                      "cancelledAt": null, "cancelledBy": null, "checkedInAt": null, "checkedOutAt": null, "version": 2 } },
    { "worker": { "id": "…", "name": "Chloé Martin", "email": "…" }, "assignment": null }
  ],
  "recentEvents": [ /* newest first, max 30, same shape as stream events */ ],
  "lastEventId": 12,          // resume the live stream after this id
  "serverTime": "…"
}
```

### `GET /api/shifts/:shiftId/events` (Server-Sent Events)

A live stream of everything that happens on the shift.

**Where the stream starts**, in priority order:
1. The `Last-Event-ID` header. Browsers send it automatically when an `EventSource` reconnects.
2. `?after=<id>`. Pass the snapshot's `lastEventId` so nothing between page load and connect is lost.
3. Otherwise, only new events.

**What arrives on the wire:**

```
retry: 3000
: connected

id: 13
data: {"id":13,"shiftId":"…","assignmentId":"…","type":"assignment.accepted","actor":"worker",
       "payload":{"workerId":"…","workerName":"Sofia Rossi","from":"invited","to":"accepted"},
       "createdAt":"…"}

: ping
```

| `type`                   | `actor`            |
| ------------------------ | ------------------ |
| `assignment.invited`     | manager            |
| `assignment.accepted`    | worker             |
| `assignment.declined`    | worker             |
| `assignment.cancelled`   | manager or worker  |
| `attendance.checked_in`  | worker             |
| `attendance.checked_out` | worker             |

A heartbeat comment (`: ping`) is sent every 15 s so proxies keep the connection open.

## Assignments

All of these return `{ "assignment": AssignmentDTO, "event": ShiftEventDTO }`, except `invite-all`.

| Method & path | Body | Transition |
| ------------- | ---- | ---------- |
| `POST /api/shifts/:shiftId/assignments` | `{ "workerId" }` | none / declined / cancelled → **invited** (`201`) |
| `POST /api/shifts/:shiftId/assignments/invite-all` | none | every worker **never invited** to this shift → **invited**, in one transaction. Returns `{ "invited": AssignmentDTO[], "events": ShiftEventDTO[] }`: `201`, or `200` with `[]` when nobody is left. Declined or cancelled workers are skipped; re-invite them one by one. |
| `POST …/assignments/:assignmentId/accept` | `{ "workerId" }` | invited → **accepted** (capacity checked) |
| `POST …/assignments/:assignmentId/decline` | `{ "workerId" }` | invited → **declined** |
| `POST …/assignments/:assignmentId/cancel` | `{ "actor": "manager" }` or `{ "actor": "worker", "workerId" }` | invited / accepted → **cancelled** |
| `POST …/assignments/:assignmentId/check-in` | `{ "workerId" }` | accepted → **checked_in** |
| `POST …/assignments/:assignmentId/check-out` | `{ "workerId" }` | checked_in → **checked_out** |

### Example

```bash
SHIFT=3f9c2a7e-6b1d-4e8a-9c5f-2d7b8e4a1c06
KARIM=44444444-4444-4444-8444-444444444444

# Manager invites Karim
curl -s -X POST localhost:4000/api/shifts/$SHIFT/assignments \
  -H 'content-type: application/json' -d "{\"workerId\":\"$KARIM\"}"

# Watch the live stream in another terminal
curl -N "localhost:4000/api/shifts/$SHIFT/events?after=0"
```
