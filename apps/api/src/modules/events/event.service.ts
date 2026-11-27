import type { ActorType, ShiftEventDTO } from "@oloodi/shared";
import type { Prisma } from "../../generated/prisma/client";
import { prisma, type Db, type Tx } from "../../lib/prisma";
import { toEventDTO } from "../../lib/mappers";

/** Postgres LISTEN/NOTIFY channel that announces new rows in shift_events. */
export const SHIFT_EVENTS_CHANNEL = "shift_events";

export interface NewShiftEvent {
  shiftId: string;
  assignmentId: string | null;
  type: string;
  actor: ActorType;
  payload: ShiftEventDTO["payload"];
  /** When it happened: the same clock the service used for the state change. */
  createdAt: Date;
}

/**
 * Appends an event inside the caller's transaction and queues a NOTIFY.
 * Postgres delivers the notification only when the transaction commits, so
 * listeners never hear about a change that was rolled back.
 *
 * Callers must hold the shift row lock (see lockShift). That serialises writers
 * per shift, so event ids are assigned in commit order and an "id > cursor"
 * replay can never skip an event.
 */
export async function appendEvent(tx: Tx, event: NewShiftEvent): Promise<ShiftEventDTO> {
  const row = await tx.shiftEvent.create({
    data: { ...event, payload: event.payload as Prisma.InputJsonObject },
  });
  const message = JSON.stringify({ shiftId: row.shiftId, id: Number(row.id) });
  await tx.$executeRaw`SELECT pg_notify(${SHIFT_EVENTS_CHANNEL}, ${message})`;
  return toEventDTO(row);
}

export async function listEventsAfter(
  shiftId: string,
  afterId: number,
  limit = 500,
  db: Db = prisma,
): Promise<ShiftEventDTO[]> {
  const rows = await db.shiftEvent.findMany({
    where: { shiftId, id: { gt: BigInt(afterId) } },
    orderBy: { id: "asc" },
    take: limit,
  });
  return rows.map(toEventDTO);
}

export async function listRecentEvents(
  shiftId: string,
  limit = 30,
  db: Db = prisma,
): Promise<ShiftEventDTO[]> {
  const rows = await db.shiftEvent.findMany({
    where: { shiftId },
    orderBy: { id: "desc" },
    take: limit,
  });
  return rows.map(toEventDTO);
}

export async function latestEventId(shiftId: string, db: Db = prisma): Promise<number> {
  const { _max } = await db.shiftEvent.aggregate({ where: { shiftId }, _max: { id: true } });
  return _max.id == null ? 0 : Number(_max.id);
}
