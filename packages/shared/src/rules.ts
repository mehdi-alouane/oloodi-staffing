import type { ActorType, AssignmentStatus } from "./enums";
import { DomainError, type DomainErrorCode } from "./errors";
import type { AssignmentAction } from "./state-machine";
import { canTransition } from "./state-machine";

/** Workers may check in this many minutes before the shift starts. */
export const CHECK_IN_OPENS_MINUTES_BEFORE = 60;
/** An accepted worker not checked in this long after start counts as late. */
export const LATE_AFTER_MINUTES = 15;

const MINUTE = 60_000;

export interface ShiftTiming {
  startsAt: Date;
  endsAt: Date;
}

export function checkInOpensAt(shift: ShiftTiming): Date {
  return new Date(shift.startsAt.getTime() - CHECK_IN_OPENS_MINUTES_BEFORE * MINUTE);
}

export function isLate(shift: ShiftTiming, status: AssignmentStatus, now: Date): boolean {
  return status === "accepted" && now.getTime() > shift.startsAt.getTime() + LATE_AFTER_MINUTES * MINUTE;
}

export interface Refusal {
  code: Extract<DomainErrorCode, "INVALID_TRANSITION" | "FORBIDDEN" | "OUTSIDE_WINDOW">;
  message: string;
}

const forbidden = (message: string): Refusal => ({ code: "FORBIDDEN", message });
const outside = (message: string): Refusal => ({ code: "OUTSIDE_WINDOW", message });
const ENDED = "This shift has already ended.";

/**
 * Time- and actor-based rules layered on top of the state machine.
 * Returns why the action is refused, or null when it is allowed.
 * Shared by the server (authoritative) and the UI (to explain disabled buttons).
 */
export function whyNot(
  action: AssignmentAction,
  ctx: {
    shift: ShiftTiming;
    status: AssignmentStatus | null;
    actor: ActorType;
    now: Date;
  },
): Refusal | null {
  const { shift, status, actor, now } = ctx;
  const t = now.getTime();
  const ended = t >= shift.endsAt.getTime();
  const started = t >= shift.startsAt.getTime();

  if (!canTransition(status, action)) {
    return {
      code: "INVALID_TRANSITION",
      message: `Cannot ${action.replace("_", " ")} while the assignment is ${status?.replace("_", " ") ?? "not created"}.`,
    };
  }

  switch (action) {
    case "invite":
      if (actor !== "manager") return forbidden("Only a manager can invite workers.");
      return ended ? outside(ENDED) : null;
    case "accept":
    case "decline":
      if (actor !== "worker") return forbidden("Only the invited worker can respond.");
      return ended ? outside(ENDED) : null;
    case "cancel":
      if (actor === "worker" && status === "accepted" && started) {
        return outside("The shift has started. Contact your manager to cancel.");
      }
      return ended ? outside(ENDED) : null;
    case "check_in":
      if (actor !== "worker") return forbidden("Only the worker can check in.");
      if (t < checkInOpensAt(shift).getTime()) {
        return outside(
          `Check-in opens ${CHECK_IN_OPENS_MINUTES_BEFORE} minutes before the shift starts.`,
        );
      }
      return ended ? outside(ENDED) : null;
    case "check_out":
      return actor !== "worker" ? forbidden("Only the worker can check out.") : null;
  }
}

export function assertAllowed(action: AssignmentAction, ctx: Parameters<typeof whyNot>[1]): void {
  const refusal = whyNot(action, ctx);
  if (refusal) throw new DomainError(refusal.code, refusal.message);
}
