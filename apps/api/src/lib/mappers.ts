import type { AssignmentDTO, ShiftDTO, ShiftEventDTO, WorkerDTO } from "@oloodi/shared";
import type { Shift, ShiftAssignment, ShiftEvent, Worker } from "../generated/prisma/client";

const iso = (d: Date | null) => (d ? d.toISOString() : null);

export const toShiftDTO = (s: Shift): ShiftDTO => ({
  id: s.id,
  title: s.title,
  location: s.location,
  role: s.role,
  startsAt: s.startsAt.toISOString(),
  endsAt: s.endsAt.toISOString(),
  capacity: s.capacity,
});

export const toWorkerDTO = (w: Pick<Worker, "id" | "name" | "email" | "phone">): WorkerDTO => ({
  id: w.id,
  name: w.name,
  email: w.email,
  phone: w.phone,
});

export const toAssignmentDTO = (a: ShiftAssignment): AssignmentDTO => ({
  id: a.id,
  workerId: a.workerId,
  status: a.status,
  invitedAt: a.invitedAt.toISOString(),
  respondedAt: iso(a.respondedAt),
  cancelledAt: iso(a.cancelledAt),
  cancelledBy: a.cancelledBy,
  checkedInAt: iso(a.checkedInAt),
  checkedOutAt: iso(a.checkedOutAt),
  version: a.version,
});

export const toEventDTO = (e: ShiftEvent): ShiftEventDTO => ({
  // bigint in the database; ids stay far below 2^53 so a JS number is safe.
  id: Number(e.id),
  shiftId: e.shiftId,
  assignmentId: e.assignmentId,
  type: e.type,
  actor: e.actor,
  payload: e.payload as ShiftEventDTO["payload"],
  createdAt: e.createdAt.toISOString(),
});
