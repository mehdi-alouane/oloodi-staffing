import { describe, expect, it } from "vitest";
import { formatCountdown, formatElapsed } from "../src/format";

describe("formatCountdown", () => {
  const now = new Date("2026-01-01T08:00:00Z");
  const at = (minutes: number, seconds = 0) =>
    new Date(now.getTime() + minutes * 60_000 + seconds * 1000).toISOString();

  it("rounds partial minutes up", () => {
    expect(formatCountdown(at(11, 10), now)).toBe("12 min");
  });
  it("says less than a minute at the end", () => {
    expect(formatCountdown(at(0, 30), now)).toBe("less than a minute");
    expect(formatCountdown(at(-1), now)).toBe("less than a minute");
  });
  it("uses hours past 60 minutes", () => {
    expect(formatCountdown(at(60), now)).toBe("1 h");
    expect(formatCountdown(at(125), now)).toBe("2 h 5 min");
  });
});

describe("formatElapsed", () => {
  it("rounds down and never goes negative", () => {
    const from = "2026-01-01T08:00:00Z";
    expect(formatElapsed(from, new Date("2026-01-01T15:50:59Z"))).toBe("7 h 50 min");
    expect(formatElapsed(from, new Date("2026-01-01T07:00:00Z"))).toBe("0 min");
  });
});
