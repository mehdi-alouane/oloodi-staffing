import type {
  ApiErrorBody,
  AssignmentDTO,
  AssignmentTransition,
  ShiftEventDTO,
  ShiftSnapshot,
} from "@oloodi/shared";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/** Base URL of the Express API, as seen from the browser. */
export const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers },
    cache: "no-store",
  });
  const body = (await res.json().catch(() => null)) as (T & Partial<ApiErrorBody>) | null;
  if (!res.ok) {
    throw new ApiError(
      res.status,
      body?.error?.code ?? "UNKNOWN",
      body?.error?.message ?? `Request failed (${res.status}).`,
    );
  }
  return body as T;
}

const post = <T>(url: string, body: unknown) =>
  request<T>(url, { method: "POST", body: JSON.stringify(body) });

type MutationResult = { assignment: AssignmentDTO; event: ShiftEventDTO };

const ACTION_PATH: Record<AssignmentTransition, string> = {
  accept: "accept",
  decline: "decline",
  cancel: "cancel",
  check_in: "check-in",
  check_out: "check-out",
};

export const shiftApi = {
  snapshot: (shiftId: string) => request<ShiftSnapshot>(`/api/shifts/${shiftId}`),

  invite: (shiftId: string, workerId: string) =>
    post<MutationResult>(`/api/shifts/${shiftId}/assignments`, { workerId }),

  inviteAll: (shiftId: string) =>
    post<{ invited: AssignmentDTO[]; events: ShiftEventDTO[] }>(
      `/api/shifts/${shiftId}/assignments/invite-all`,
      {},
    ),

  eventsUrl: (shiftId: string, after: number) =>
    `${API_BASE_URL}/api/shifts/${shiftId}/events?after=${after}`,

  transition: (
    shiftId: string,
    assignmentId: string,
    action: AssignmentTransition,
    body: { workerId: string } | { actor: "manager" } | { actor: "worker"; workerId: string },
  ) =>
    post<MutationResult>(
      `/api/shifts/${shiftId}/assignments/${assignmentId}/${ACTION_PATH[action]}`,
      body,
    ),
};
