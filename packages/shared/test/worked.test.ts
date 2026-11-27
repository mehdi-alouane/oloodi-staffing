import { describe, expect, it } from "vitest";
import { workedTime } from "../src";

describe("workedTime", () => {
  const now = new Date("2026-01-01T20:00:00Z");

  it("is null before check-in", () => {
    expect(workedTime({ checkedInAt: null, checkedOutAt: null }, now)).toBeNull();
  });

  it("counts from check-in to check-out, rounded down", () => {
    expect(
      workedTime({ checkedInAt: "2026-01-01T08:00:00Z", checkedOutAt: "2026-01-01T15:50:59Z" }, now),
    ).toEqual({ minutes: 470, running: false });
  });

  it("keeps running until now while checked in", () => {
    expect(workedTime({ checkedInAt: "2026-01-01T18:45:00Z", checkedOutAt: null }, now)).toEqual({
      minutes: 75,
      running: true,
    });
  });

  it("never goes negative", () => {
    expect(
      workedTime({ checkedInAt: "2026-01-01T21:00:00Z", checkedOutAt: null }, now)?.minutes,
    ).toBe(0);
  });
});
