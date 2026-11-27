import {
  DomainError,
  FILLED_STATUSES,
  LATE_AFTER_MINUTES,
  deriveStats,
  type ShiftSnapshot,
  type ShiftSummary,
  type StatusCounts,
} from "@oloodi/shared";
import { Prisma } from "../../generated/prisma/client";
import { prisma } from "../../lib/prisma";
import { toAssignmentDTO, toShiftDTO, toWorkerDTO } from "../../lib/mappers";
import { latestEventId, listRecentEvents } from "../events/event.service";

export async function assertShiftExists(shiftId: string): Promise<void> {
  const found = await prisma.shift.findUnique({ where: { id: shiftId }, select: { id: true } });
  if (!found) throw new DomainError("NOT_FOUND", "Shift not found.");
}

/**
 * Everything a dashboard needs, read from one consistent snapshot (REPEATABLE READ),
 * so the stats, roster and lastEventId always agree with each other.
 */
export async function getShiftSnapshot(shiftId: string, now = new Date()): Promise<ShiftSnapshot> {
  return prisma.$transaction(
    async (tx) => {
      const shift = await tx.shift.findUnique({ where: { id: shiftId } });
      if (!shift) throw new DomainError("NOT_FOUND", "Shift not found.");

      // Dashboard statistics are aggregated in SQL rather than in application code.
      const [counts] = await tx.$queryRaw<StatusCounts[]>`
        SELECT
          count(*) FILTER (WHERE a.status = 'invited')::int     AS "invited",
          count(*) FILTER (WHERE a.status = 'accepted')::int    AS "accepted",
          count(*) FILTER (WHERE a.status = 'declined')::int    AS "declined",
          count(*) FILTER (WHERE a.status = 'cancelled')::int   AS "cancelled",
          count(*) FILTER (WHERE a.status = 'checked_in')::int  AS "checkedIn",
          count(*) FILTER (WHERE a.status = 'checked_out')::int AS "checkedOut",
          count(*) FILTER (
            WHERE a.status = 'accepted'
              AND ${now}::timestamptz > s.starts_at + make_interval(mins => ${LATE_AFTER_MINUTES}::int)
          )::int AS "late"
        FROM shifts s
        LEFT JOIN shift_assignments a ON a.shift_id = s.id
        WHERE s.id = ${shiftId}::uuid`;

      const workers = await tx.worker.findMany({
        orderBy: { name: "asc" },
        include: { assignments: { where: { shiftId } } },
      });

      const recentEvents = await listRecentEvents(shiftId, 30, tx);
      const lastEventId = await latestEventId(shiftId, tx);

      return {
        shift: toShiftDTO(shift),
        stats: deriveStats(counts, shift.capacity),
        roster: workers.map((w) => ({
          worker: toWorkerDTO(w),
          assignment: w.assignments[0] ? toAssignmentDTO(w.assignments[0]) : null,
        })),
        recentEvents,
        lastEventId,
        serverTime: now.toISOString(),
      };
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
  );
}

export async function listShifts(): Promise<ShiftSummary[]> {
  const [shifts, filled] = await Promise.all([
    prisma.shift.findMany({ orderBy: { startsAt: "asc" } }),
    prisma.shiftAssignment.groupBy({
      by: ["shiftId"],
      where: { status: { in: [...FILLED_STATUSES] } },
      _count: { _all: true },
    }),
  ]);
  const filledByShift = new Map(filled.map((f) => [f.shiftId, f._count._all]));
  return shifts.map((s) => ({ ...toShiftDTO(s), filled: filledByShift.get(s.id) ?? 0 }));
}
