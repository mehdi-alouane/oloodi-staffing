import type { ActorType, AssignmentStatus } from "./enums";

// JSON-safe shapes shared by the API, Server Components and Client Components.
// Dates are ISO strings so server-rendered data and API responses are identical.

export interface ShiftDTO {
  id: string;
  title: string;
  location: string;
  role: string;
  startsAt: string;
  endsAt: string;
  capacity: number;
}

export interface WorkerDTO {
  id: string;
  name: string;
  email: string;
  phone: string | null;
}

export interface AssignmentDTO {
  id: string;
  workerId: string;
  status: AssignmentStatus;
  invitedAt: string;
  respondedAt: string | null;
  cancelledAt: string | null;
  cancelledBy: ActorType | null;
  checkedInAt: string | null;
  checkedOutAt: string | null;
  version: number;
}

export interface RosterEntry {
  worker: WorkerDTO;
  assignment: AssignmentDTO | null;
}

export interface StatusCounts {
  invited: number;
  accepted: number;
  declined: number;
  cancelled: number;
  checkedIn: number;
  checkedOut: number;
  late: number;
}

export interface ShiftStats extends StatusCounts {
  capacity: number;
  /** accepted + checked in + checked out */
  filled: number;
  openSlots: number;
  /** filled / capacity, 0..1 */
  fillRate: number;
  /** (checked in + checked out) / filled, 0..1; 0 when nobody is booked */
  attendanceRate: number;
}

export interface ShiftEventDTO {
  id: number;
  shiftId: string;
  assignmentId: string | null;
  type: string;
  actor: ActorType;
  payload: {
    workerId?: string;
    workerName?: string;
    from?: AssignmentStatus | null;
    to?: AssignmentStatus;
    [key: string]: unknown;
  };
  createdAt: string;
}

export interface ShiftSnapshot {
  shift: ShiftDTO;
  stats: ShiftStats;
  roster: RosterEntry[];
  recentEvents: ShiftEventDTO[];
  /** Highest event id included in this snapshot; the SSE stream resumes after it. */
  lastEventId: number;
  serverTime: string;
}

export interface ShiftSummary extends ShiftDTO {
  filled: number;
}

export interface ApiErrorBody {
  error: { code: string; message: string; issues?: unknown };
}
