import { describe, expect, it } from "vitest";
import {
  ASSIGNMENT_STATUSES,
  DomainError,
  TRANSITIONS,
  canTransition,
  isFilled,
  nextStatus,
  type AssignmentAction,
  type AssignmentStatus,
} from "../src";

describe("assignment state machine", () => {
  it.each<[AssignmentStatus | null, AssignmentAction, AssignmentStatus]>([
    [null, "invite", "invited"],
    ["declined", "invite", "invited"],
    ["cancelled", "invite", "invited"],
    ["invited", "accept", "accepted"],
    ["invited", "decline", "declined"],
    ["invited", "cancel", "cancelled"],
    ["accepted", "cancel", "cancelled"],
    ["accepted", "check_in", "checked_in"],
    ["checked_in", "check_out", "checked_out"],
  ])("%s --%s--> %s", (from, action, to) => {
    expect(nextStatus(from, action)).toBe(to);
  });

  it("rejects every transition not in the table", () => {
    const actions = Object.keys(TRANSITIONS) as AssignmentAction[];
    for (const status of [null, ...ASSIGNMENT_STATUSES]) {
      for (const action of actions) {
        const allowed = TRANSITIONS[action].from.includes(status);
        expect(canTransition(status, action), `${status} ${action}`).toBe(allowed);
        if (!allowed) {
          expect(() => nextStatus(status, action)).toThrow(DomainError);
        }
      }
    }
  });

  it("cannot check in without accepting first", () => {
    expect(() => nextStatus("invited", "check_in")).toThrowError(/Cannot check in/);
  });

  it("cannot cancel once on site", () => {
    expect(canTransition("checked_in", "cancel")).toBe(false);
  });

  it("counts confirmed, on-site and completed workers as filling a slot", () => {
    expect(ASSIGNMENT_STATUSES.filter(isFilled)).toEqual(["accepted", "checked_in", "checked_out"]);
  });
});
