import { describe, expect, it } from "vitest";
import {
  CHECK_IN_OPENS_MINUTES_BEFORE,
  DomainError,
  LATE_AFTER_MINUTES,
  assertAllowed,
  isLate,
  whyNot,
} from "../src";

const MIN = 60_000;
const start = new Date("2026-12-01T17:00:00Z");
const shift = { startsAt: start, endsAt: new Date(start.getTime() + 8 * 60 * MIN) };
const at = (minutesFromStart: number) => new Date(start.getTime() + minutesFromStart * MIN);

describe("time and actor rules", () => {
  it("opens check-in a fixed time before the start", () => {
    const ctx = { shift, status: "accepted" as const, actor: "worker" as const };
    expect(whyNot("check_in", { ...ctx, now: at(-CHECK_IN_OPENS_MINUTES_BEFORE - 1) })?.code).toBe(
      "OUTSIDE_WINDOW",
    );
    expect(whyNot("check_in", { ...ctx, now: at(-CHECK_IN_OPENS_MINUTES_BEFORE) })).toBeNull();
    expect(whyNot("check_in", { ...ctx, now: at(30) })).toBeNull();
  });

  it("closes check-in when the shift ends", () => {
    const refusal = whyNot("check_in", {
      shift,
      status: "accepted",
      actor: "worker",
      now: at(8 * 60),
    });
    expect(refusal?.code).toBe("OUTSIDE_WINDOW");
  });

  it("lets workers cancel only before the shift starts; managers any time before it ends", () => {
    const base = { shift, status: "accepted" as const };
    expect(whyNot("cancel", { ...base, actor: "worker", now: at(-5) })).toBeNull();
    expect(whyNot("cancel", { ...base, actor: "worker", now: at(5) })?.code).toBe("OUTSIDE_WINDOW");
    expect(whyNot("cancel", { ...base, actor: "manager", now: at(5) })).toBeNull();
  });

  it("only managers invite and only workers respond", () => {
    expect(whyNot("invite", { shift, status: null, actor: "worker", now: at(-60) })?.code).toBe(
      "FORBIDDEN",
    );
    expect(whyNot("accept", { shift, status: "invited", actor: "manager", now: at(-60) })?.code).toBe(
      "FORBIDDEN",
    );
  });

  it("reports invalid transitions before anything else", () => {
    expect(whyNot("accept", { shift, status: "declined", actor: "worker", now: at(-60) })?.code).toBe(
      "INVALID_TRANSITION",
    );
  });

  it("assertAllowed throws a DomainError with the right HTTP status", () => {
    try {
      assertAllowed("check_out", { shift, status: "accepted", actor: "worker", now: at(0) });
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(DomainError);
      expect((err as DomainError).status).toBe(409);
    }
  });

  it("flags confirmed workers as late after the grace period", () => {
    expect(isLate(shift, "accepted", at(LATE_AFTER_MINUTES))).toBe(false);
    expect(isLate(shift, "accepted", at(LATE_AFTER_MINUTES + 1))).toBe(true);
    expect(isLate(shift, "checked_in", at(60))).toBe(false);
  });
});
