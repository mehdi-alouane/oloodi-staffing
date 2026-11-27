export const ASSIGNMENT_STATUSES = [
  "invited",
  "accepted",
  "declined",
  "cancelled",
  "checked_in",
  "checked_out",
] as const;
export type AssignmentStatus = (typeof ASSIGNMENT_STATUSES)[number];

export const ACTOR_TYPES = ["manager", "worker", "system"] as const;
export type ActorType = (typeof ACTOR_TYPES)[number];
