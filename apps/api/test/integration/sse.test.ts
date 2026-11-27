import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import type { ShiftEventDTO } from "@oloodi/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../src/app";
import { prisma } from "../../src/lib/prisma";
import { broker } from "../../src/modules/events/broker";
import { inviteWorker, transitionAssignment } from "../../src/modules/assignments/assignment.service";
import { createShift, createWorkers, resetDb } from "../helpers";

let server: Server;
let base: string;

beforeAll(async () => {
  server = createApp().listen(0);
  await new Promise((r) => server.once("listening", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(async () => {
  server.closeAllConnections();
  server.close();
  await broker.close();
  await prisma.$disconnect();
});
beforeEach(resetDb);

/** Opens an SSE stream and collects parsed events until `count` arrive. */
async function collect(
  url: string,
  count: number,
  opts: { headers?: Record<string, string>; whileOpen?: () => Promise<void> } = {},
): Promise<ShiftEventDTO[]> {
  const controller = new AbortController();
  const res = await fetch(url, { headers: opts.headers, signal: controller.signal });
  expect(res.headers.get("content-type")).toMatch(/text\/event-stream/);

  const events: ShiftEventDTO[] = [];
  const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
  const timeout = setTimeout(() => controller.abort(), 5_000);
  let buffer = "";
  const reading = (async () => {
    while (events.length < count) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += value;
      let sep;
      while ((sep = buffer.indexOf("\n\n")) >= 0) {
        const frame = buffer.slice(0, sep);
        buffer = buffer.slice(sep + 2);
        const data = frame.split("\n").find((l) => l.startsWith("data: "));
        if (data) events.push(JSON.parse(data.slice(6)));
      }
    }
  })();

  await opts.whileOpen?.();
  await reading.catch(() => {});
  clearTimeout(timeout);
  controller.abort();
  return events;
}

describe("live event stream", () => {
  it("pushes events committed after the client connected", async () => {
    const shift = await createShift();
    const [w] = await createWorkers(1);

    const events = await collect(`${base}/api/shifts/${shift.id}/events`, 2, {
      whileOpen: async () => {
        await new Promise((r) => setTimeout(r, 200));
        const { assignment } = await inviteWorker({ shiftId: shift.id, workerId: w.id });
        await transitionAssignment({
          shiftId: shift.id,
          assignmentId: assignment.id,
          action: "accept",
          actor: "worker",
          workerId: w.id,
        });
      },
    });

    expect(events.map((e) => e.type)).toEqual(["assignment.invited", "assignment.accepted"]);
    expect(events[1].payload).toMatchObject({ workerId: w.id, from: "invited", to: "accepted" });
  });

  it("replays missed events after Last-Event-ID on reconnect, in order", async () => {
    const shift = await createShift({ capacity: 5 });
    const workers = await createWorkers(4);
    const ids: number[] = [];
    for (const w of workers) {
      ids.push((await inviteWorker({ shiftId: shift.id, workerId: w.id })).event.id);
    }

    // Client saw the first event, then dropped. It reconnects with Last-Event-ID.
    const events = await collect(`${base}/api/shifts/${shift.id}/events?after=0`, 3, {
      headers: { "Last-Event-ID": String(ids[0]) },
    });
    expect(events.map((e) => e.id)).toEqual(ids.slice(1));
  });

  it("does not deliver rolled-back changes", async () => {
    const shift = await createShift({ capacity: 1 });
    const [a, b] = await createWorkers(2);
    const ia = await inviteWorker({ shiftId: shift.id, workerId: a.id });
    const ib = await inviteWorker({ shiftId: shift.id, workerId: b.id });
    await transitionAssignment({
      shiftId: shift.id,
      assignmentId: ia.assignment.id,
      action: "accept",
      actor: "worker",
      workerId: a.id,
    });

    const events = await collect(`${base}/api/shifts/${shift.id}/events`, 1, {
      whileOpen: async () => {
        await new Promise((r) => setTimeout(r, 200));
        // Fails with SHIFT_FULL inside the transaction → no event, no NOTIFY.
        await expect(
          transitionAssignment({
            shiftId: shift.id,
            assignmentId: ib.assignment.id,
            action: "accept",
            actor: "worker",
            workerId: b.id,
          }),
        ).rejects.toThrow(/filled/);
        await transitionAssignment({
          shiftId: shift.id,
          assignmentId: ib.assignment.id,
          action: "decline",
          actor: "worker",
          workerId: b.id,
        });
      },
    });
    expect(events.map((e) => e.type)).toEqual(["assignment.declined"]);
  });

  it("returns 404 for an unknown shift instead of opening a stream", async () => {
    const res = await fetch(`${base}/api/shifts/00000000-0000-4000-8000-000000000000/events`);
    expect(res.status).toBe(404);
  });
});
