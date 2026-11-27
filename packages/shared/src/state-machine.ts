import type { AssignmentStatus } from "./enums";
import { DomainError } from "./errors";

export type AssignmentAction =
  | "invite"
  | "accept"
  | "decline"
  | "cancel"
  | "check_in"
  | "check_out";

/** Transitions on an existing assignment (everything except creating it). */
export type AssignmentTransition = Exclude<AssignmentAction, "invite">;

/**
 * The full lifecycle of a worker on a shift.
 *
 *   (none) ──invite──▶ invited ──accept──▶ accepted ──check_in──▶ checked_in ──check_out──▶ checked_out
 *                         │                   │
 *                      decline              cancel
 *                         ▼                   ▼
 *                      declined           cancelled
 *
 * `invited` can also be cancelled (manager withdraws the invite).
 * `declined` and `cancelled` can be re-invited.
 * `null` stands for "no assignment row yet".
 */
export const TRANSITIONS: Record<
  AssignmentAction,
  { from: readonly (AssignmentStatus | null)[]; to: AssignmentStatus }
> = {
  invite: { from: [null, "declined", "cancelled"], to: "invited" },
  accept: { from: ["invited"], to: "accepted" },
  decline: { from: ["invited"], to: "declined" },
  cancel: { from: ["invited", "accepted"], to: "cancelled" },
  check_in: { from: ["accepted"], to: "checked_in" },
  check_out: { from: ["checked_in"], to: "checked_out" },
};

/** Statuses that occupy one of the shift's slots. */
export const FILLED_STATUSES = ["accepted", "checked_in", "checked_out"] as const satisfies
  readonly AssignmentStatus[];

export function isFilled(status: AssignmentStatus): boolean {
  return (FILLED_STATUSES as readonly AssignmentStatus[]).includes(status);
}

export function canTransition(
  current: AssignmentStatus | null,
  action: AssignmentAction,
): boolean {
  return TRANSITIONS[action].from.includes(current);
}

export function nextStatus(
  current: AssignmentStatus | null,
  action: AssignmentAction,
): AssignmentStatus {
  if (!canTransition(current, action)) {
    throw new DomainError(
      "INVALID_TRANSITION",
      `Cannot ${action.replace("_", " ")} an assignment that is ${current ?? "not created"}.`,
    );
  }
  return TRANSITIONS[action].to;
}
