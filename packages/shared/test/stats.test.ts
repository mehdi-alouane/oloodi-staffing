import { describe, expect, it } from "vitest";
import { deriveStats } from "../src";

const zero = { invited: 0, accepted: 0, declined: 0, cancelled: 0, checkedIn: 0, checkedOut: 0, late: 0 };

describe("deriveStats", () => {
  it("computes fill and attendance rates", () => {
    const s = deriveStats({ ...zero, accepted: 1, checkedIn: 2, checkedOut: 1, invited: 3 }, 5);
    expect(s.filled).toBe(4);
    expect(s.openSlots).toBe(1);
    expect(s.fillRate).toBeCloseTo(0.8);
    expect(s.attendanceRate).toBeCloseTo(0.75);
  });

  it("handles an empty shift without dividing by zero", () => {
    const s = deriveStats(zero, 3);
    expect(s).toMatchObject({ filled: 0, openSlots: 3, fillRate: 0, attendanceRate: 0 });
  });
});
