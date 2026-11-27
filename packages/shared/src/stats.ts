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
