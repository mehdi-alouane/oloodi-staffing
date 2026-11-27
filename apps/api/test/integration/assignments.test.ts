import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../src/app";
import { prisma } from "../../src/lib/prisma";
import { createShift, createWorkers, resetDb } from "../helpers";

const app = createApp();

beforeEach(resetDb);
afterAll(() => prisma.$disconnect());

const invite = (shiftId: string, workerId: string) =>
  request(app).post(`/api/shifts/${shiftId}/assignments`).send({ workerId });

const act = (shiftId: string, assignmentId: string, action: string, body: object) =>
  request(app).post(`/api/shifts/${shiftId}/assignments/${assignmentId}/${action}`).send(body);

describe("assignment lifecycle", () => {
  it("invite → accept → check in → check out, with an event for every step", async () => {
    const shift = await createShift({ capacity: 2 });
    const [worker] = await createWorkers(1);
    const me = { workerId: worker.id };

    const invited = await invite(shift.id, worker.id).expect(201);
    const id = invited.body.assignment.id;
    expect(invited.body.assignment.status).toBe("invited");

    await act(shift.id, id, "accept", me).expect(200);
    await act(shift.id, id, "check-in", me).expect(200);
    const done = await act(shift.id, id, "check-out", me).expect(200);

    expect(done.body.assignment).toMatchObject({ status: "checked_out", version: 4 });
    expect(done.body.assignment.checkedInAt).not.toBeNull();

    const events = await prisma.shiftEvent.findMany({ orderBy: { id: "asc" } });
    expect(events.map((e) => e.type)).toEqual([
      "assignment.invited",
      "assignment.accepted",
      "attendance.checked_in",
      "attendance.checked_out",
    ]);

    const snapshot = await request(app).get(`/api/shifts/${shift.id}`).expect(200);
    expect(snapshot.body.stats).toMatchObject({ filled: 1, checkedOut: 1, attendanceRate: 1 });
    expect(snapshot.body.lastEventId).toBe(Number(events.at(-1)!.id));
  });

  it("supports re-inviting a worker who declined", async () => {
    const shift = await createShift();
    const [worker] = await createWorkers(1);
    const { body } = await invite(shift.id, worker.id).expect(201);
    await act(shift.id, body.assignment.id, "decline", { workerId: worker.id }).expect(200);

    const again = await invite(shift.id, worker.id).expect(201);
    expect(again.body.assignment).toMatchObject({ id: body.assignment.id, status: "invited" });
  });

  it("rejects a second invite while one is pending", async () => {
    const shift = await createShift();
    const [worker] = await createWorkers(1);
    await invite(shift.id, worker.id).expect(201);
    const res = await invite(shift.id, worker.id).expect(409);
    expect(res.body.error.code).toBe("INVALID_TRANSITION");
  });
});

describe("invite all", () => {
  const inviteAll = (shiftId: string) =>
    request(app).post(`/api/shifts/${shiftId}/assignments/invite-all`).send();

  it("invites only workers never invited, with one event each", async () => {
    const shift = await createShift();
    const [declined, pending, fresh1, fresh2] = await createWorkers(4);
    const d = (await invite(shift.id, declined.id)).body.assignment.id;
    await act(shift.id, d, "decline", { workerId: declined.id }).expect(200);
    await invite(shift.id, pending.id).expect(201);

    const res = await inviteAll(shift.id).expect(201);
    expect(res.body.invited.map((a: { workerId: string }) => a.workerId).sort()).toEqual(
      [fresh1.id, fresh2.id].sort(),
    );
    expect(res.body.events).toHaveLength(2);

    const statuses = await prisma.shiftAssignment.findMany({ where: { shiftId: shift.id } });
    expect(statuses.find((a) => a.workerId === declined.id)?.status).toBe("declined");
    expect(statuses.filter((a) => a.status === "invited")).toHaveLength(3);
  });

  it("is a no-op when everyone has already been invited", async () => {
    const shift = await createShift();
    await createWorkers(2);
    await inviteAll(shift.id).expect(201);
    const again = await inviteAll(shift.id).expect(200);
    expect(again.body.invited).toEqual([]);
  });

  it("refuses once the shift has ended", async () => {
    const shift = await createShift({ startsInMinutes: -9 * 60 });
    await createWorkers(1);
    const res = await inviteAll(shift.id).expect(422);
    expect(res.body.error.code).toBe("OUTSIDE_WINDOW");
  });

  it("returns 404 for an unknown shift", async () => {
    await inviteAll("00000000-0000-4000-8000-000000000000").expect(404);
  });
});

describe("business rules", () => {
  it("never overbooks: concurrent accepts for the last slots", async () => {
    const shift = await createShift({ capacity: 2 });
    const workers = await createWorkers(8);
    const assignments = await Promise.all(
      workers.map(async (w) => (await invite(shift.id, w.id).expect(201)).body.assignment.id),
    );

    // All eight workers hit "accept" at the same moment.
    const results = await Promise.all(
      assignments.map((id, i) => act(shift.id, id, "accept", { workerId: workers[i].id })),
    );

    const ok = results.filter((r) => r.status === 200);
    const full = results.filter((r) => r.status === 409);
    expect(ok).toHaveLength(2);
    expect(full).toHaveLength(6);
    expect(full.every((r) => r.body.error.code === "SHIFT_FULL")).toBe(true);

    const filled = await prisma.shiftAssignment.count({
      where: { shiftId: shift.id, status: "accepted" },
    });
    expect(filled).toBe(2);
  });

  it("a cancellation frees the slot for someone else", async () => {
    const shift = await createShift({ capacity: 1 });
    const [a, b] = await createWorkers(2);
    const ia = (await invite(shift.id, a.id)).body.assignment.id;
    const ib = (await invite(shift.id, b.id)).body.assignment.id;

    await act(shift.id, ia, "accept", { workerId: a.id }).expect(200);
    await act(shift.id, ib, "accept", { workerId: b.id }).expect(409);
    await act(shift.id, ia, "cancel", { actor: "worker", workerId: a.id }).expect(200);
    await act(shift.id, ib, "accept", { workerId: b.id }).expect(200);
  });

  it("refuses check-in before the window opens", async () => {
    const shift = await createShift({ startsInMinutes: 24 * 60 });
    const [worker] = await createWorkers(1);
    const id = (await invite(shift.id, worker.id)).body.assignment.id;
    await act(shift.id, id, "accept", { workerId: worker.id }).expect(200);

    const res = await act(shift.id, id, "check-in", { workerId: worker.id }).expect(422);
    expect(res.body.error.code).toBe("OUTSIDE_WINDOW");
  });

  it("refuses a worker cancelling after the shift started, but lets the manager", async () => {
    const shift = await createShift({ startsInMinutes: -10 });
    const [worker] = await createWorkers(1);
    const id = (await invite(shift.id, worker.id)).body.assignment.id;
    await act(shift.id, id, "accept", { workerId: worker.id }).expect(200);

    await act(shift.id, id, "cancel", { actor: "worker", workerId: worker.id }).expect(422);
    const res = await act(shift.id, id, "cancel", { actor: "manager" }).expect(200);
    expect(res.body.assignment).toMatchObject({ status: "cancelled", cancelledBy: "manager" });
  });

  it("refuses acting on someone else's assignment", async () => {
    const shift = await createShift();
    const [owner, intruder] = await createWorkers(2);
    const id = (await invite(shift.id, owner.id)).body.assignment.id;
    const res = await act(shift.id, id, "accept", { workerId: intruder.id }).expect(403);
    expect(res.body.error.code).toBe("FORBIDDEN");
  });

  it("returns 404 for an assignment that belongs to another shift", async () => {
    const [s1, s2] = [await createShift(), await createShift()];
    const [worker] = await createWorkers(1);
    const id = (await invite(s1.id, worker.id)).body.assignment.id;
    await act(s2.id, id, "accept", { workerId: worker.id }).expect(404);
  });

  it("reports late workers in the statistics", async () => {
    const shift = await createShift({ startsInMinutes: -30, capacity: 3 });
    const [late, onTime] = await createWorkers(2);
    const il = (await invite(shift.id, late.id)).body.assignment.id;
    const io = (await invite(shift.id, onTime.id)).body.assignment.id;
    await act(shift.id, il, "accept", { workerId: late.id });
    await act(shift.id, io, "accept", { workerId: onTime.id });
    await act(shift.id, io, "check-in", { workerId: onTime.id });

    const { body } = await request(app).get(`/api/shifts/${shift.id}`).expect(200);
    expect(body.stats).toMatchObject({ late: 1, checkedIn: 1, filled: 2, attendanceRate: 0.5 });
  });
});
