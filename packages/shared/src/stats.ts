import type { ShiftStats, StatusCounts } from "./types";

/** Derives the dashboard ratios from raw status counts (computed in SQL). */
export function deriveStats(counts: StatusCounts, capacity: number): ShiftStats {
  const filled = counts.accepted + counts.checkedIn + counts.checkedOut;
  const present = counts.checkedIn + counts.checkedOut;
  return {
    ...counts,
    capacity,
    filled,
    openSlots: Math.max(capacity - filled, 0),
    fillRate: capacity > 0 ? filled / capacity : 0,
    attendanceRate: filled > 0 ? present / filled : 0,
  };
}

/** Time worked on one assignment, from clock-in to clock-out. */
export interface WorkedTime {
  /** Whole minutes, rounded down. */
  minutes: number;
  /** Still on site: the count keeps running until check-out. */
  running: boolean;
}

/**
 * Minutes between check-in and check-out, or until `now` while still checked in.
 * Null when the worker never checked in.
 */
export function workedTime(
  a: { checkedInAt: string | null; checkedOutAt: string | null },
  now: Date,
): WorkedTime | null {
  if (!a.checkedInAt) return null;
  const end = a.checkedOutAt ? new Date(a.checkedOutAt) : now;
  const ms = end.getTime() - new Date(a.checkedInAt).getTime();
  return { minutes: Math.max(0, Math.floor(ms / 60_000)), running: !a.checkedOutAt };
}
