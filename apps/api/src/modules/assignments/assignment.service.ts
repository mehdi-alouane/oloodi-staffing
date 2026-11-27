import {
  DomainError,
  FILLED_STATUSES,
  assertAllowed,
  nextStatus,
  type ActorType,
  type AssignmentDTO,
  type AssignmentTransition,
  type ShiftEventDTO,
} from "@oloodi/shared";
import type { Prisma } from "../../generated/prisma/client";
import { prisma, type Tx } from "../../lib/prisma";
import { toAssignmentDTO } from "../../lib/mappers";
import { appendEvent } from "../events/event.service";

export interface AssignmentResult {
  assignment: AssignmentDTO;
  event: ShiftEventDTO;
}

const TX_OPTIONS = { maxWait: 5_000, timeout: 10_000 };

/**
 * Locks the shift row (SELECT … FOR UPDATE) for the rest of the transaction.
 *
 * Every write to a shift's assignments takes this lock first, which gives us:
 *  - a correct capacity check: two workers cannot both take the last slot, and
 *  - event ids assigned in commit order (see appendEvent).
 */
async function lockShift(tx: Tx, shiftId: string) {
  const locked = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM shifts WHERE id = ${shiftId}::uuid FOR UPDATE`;
  if (locked.length === 0) throw new DomainError("NOT_FOUND", "Shift not found.");
  return tx.shift.findUniqueOrThrow({ where: { id: shiftId } });
}

/** Manager invites a worker, or re-invites one who declined or was cancelled. */
export async function inviteWorker(input: {
  shiftId: string;
  workerId: string;
  now?: Date;
}): Promise<AssignmentResult> {
  const now = input.now ?? new Date();

  return prisma.$transaction(async (tx) => {
    const shift = await lockShift(tx, input.shiftId);

    const worker = await tx.worker.findUnique({ where: { id: input.workerId } });
    if (!worker) throw new DomainError("NOT_FOUND", "Worker not found.");

    const existing = await tx.shiftAssignment.findUnique({
      where: { shiftId_workerId: { shiftId: shift.id, workerId: worker.id } },
    });

    assertAllowed("invite", { shift, status: existing?.status ?? null, actor: "manager", now });

    const reset = {
      status: "invited" as const,
      invitedAt: now,
      respondedAt: null,
      cancelledAt: null,
      cancelledBy: null,
      checkedInAt: null,
      checkedOutAt: null,
    };

    const assignment = existing
      ? await tx.shiftAssignment.update({
          where: { id: existing.id },
          data: { ...reset, version: { increment: 1 } },
        })
      : await tx.shiftAssignment.create({
          data: { ...reset, shiftId: shift.id, workerId: worker.id },
        });

    const event = await appendEvent(tx, {
      shiftId: shift.id,
      assignmentId: assignment.id,
      type: "assignment.invited",
      actor: "manager",
      createdAt: now,
      payload: {
        workerId: worker.id,
        workerName: worker.name,
        from: existing?.status ?? null,
        to: "invited",
      },
    });

    return { assignment: toAssignmentDTO(assignment), event };
  }, TX_OPTIONS);
}

export interface BulkInviteResult {
  invited: AssignmentDTO[];
  events: ShiftEventDTO[];
}

/**
 * Manager invites every worker who has never been invited to this shift.
 *
 * Workers who declined or were cancelled are left alone on purpose: re-inviting
 * them is a deliberate, per-person decision (see inviteWorker).
 * Runs in one transaction under the shift lock: all invitations land, or none do.
 */
export async function inviteAllUninvited(input: {
  shiftId: string;
  now?: Date;
}): Promise<BulkInviteResult> {
  const now = input.now ?? new Date();

  return prisma.$transaction(async (tx) => {
    const shift = await lockShift(tx, input.shiftId);
    assertAllowed("invite", { shift, status: null, actor: "manager", now });

    const workers = await tx.worker.findMany({
      where: { assignments: { none: { shiftId: shift.id } } },
      orderBy: { name: "asc" },
    });
    if (workers.length === 0) return { invited: [], events: [] };

    const created = await tx.shiftAssignment.createManyAndReturn({
      data: workers.map((w) => ({
        shiftId: shift.id,
        workerId: w.id,
        status: "invited" as const,
        invitedAt: now,
      })),
    });

    const nameById = new Map(workers.map((w) => [w.id, w.name]));
    const events: ShiftEventDTO[] = [];
    for (const assignment of created) {
      events.push(
        await appendEvent(tx, {
          shiftId: shift.id,
          assignmentId: assignment.id,
          type: "assignment.invited",
          actor: "manager",
          createdAt: now,
          payload: {
            workerId: assignment.workerId,
            workerName: nameById.get(assignment.workerId),
            from: null,
            to: "invited",
          },
        }),
      );
    }

    return { invited: created.map(toAssignmentDTO), events };
  }, TX_OPTIONS);
}

const EVENT_TYPE: Record<AssignmentTransition, string> = {
  accept: "assignment.accepted",
  decline: "assignment.declined",
  cancel: "assignment.cancelled",
  check_in: "attendance.checked_in",
  check_out: "attendance.checked_out",
};

function timestampPatch(
  action: AssignmentTransition,
  actor: ActorType,
  now: Date,
): Prisma.ShiftAssignmentUpdateInput {
  switch (action) {
    case "accept":
    case "decline":
      return { respondedAt: now };
    case "cancel":
      return { cancelledAt: now, cancelledBy: actor };
    case "check_in":
      return { checkedInAt: now };
    case "check_out":
      return { checkedOutAt: now };
  }
}

/**
 * Applies a state transition to an existing assignment.
 * For worker actions, `workerId` identifies the caller and must own the assignment.
 */
export async function transitionAssignment(input: {
  shiftId: string;
  assignmentId: string;
  action: AssignmentTransition;
  actor: Exclude<ActorType, "system">;
  workerId?: string;
  now?: Date;
}): Promise<AssignmentResult> {
  const now = input.now ?? new Date();
  const { action, actor } = input;

  return prisma.$transaction(async (tx) => {
    const shift = await lockShift(tx, input.shiftId);

    const current = await tx.shiftAssignment.findFirst({
      where: { id: input.assignmentId, shiftId: shift.id },
      include: { worker: { select: { name: true } } },
    });
    if (!current) throw new DomainError("NOT_FOUND", "Assignment not found for this shift.");

    if (actor === "worker" && input.workerId !== current.workerId) {
      throw new DomainError("FORBIDDEN", "This assignment belongs to another worker.");
    }

    assertAllowed(action, { shift, status: current.status, actor, now });

    if (action === "accept") {
      const filled = await tx.shiftAssignment.count({
        where: { shiftId: shift.id, status: { in: [...FILLED_STATUSES] } },
      });
      if (filled >= shift.capacity) {
        throw new DomainError("SHIFT_FULL", "Sorry, all positions on this shift have been filled.");
      }
    }

    const to = nextStatus(current.status, action);
    const assignment = await tx.shiftAssignment.update({
      where: { id: current.id },
      data: { ...timestampPatch(action, actor, now), status: to, version: { increment: 1 } },
    });

    const event = await appendEvent(tx, {
      shiftId: shift.id,
      assignmentId: current.id,
      type: EVENT_TYPE[action],
      actor,
      createdAt: now,
      payload: {
        workerId: current.workerId,
        workerName: current.worker.name,
        from: current.status,
        to,
      },
    });

    return { assignment: toAssignmentDTO(assignment), event };
  }, TX_OPTIONS);
}
