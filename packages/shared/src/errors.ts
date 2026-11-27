export type DomainErrorCode =
  | "NOT_FOUND"
  | "FORBIDDEN"
  | "INVALID_TRANSITION"
  | "SHIFT_FULL"
  | "OUTSIDE_WINDOW"
  | "ALREADY_ASSIGNED";

const HTTP_STATUS: Record<DomainErrorCode, number> = {
  NOT_FOUND: 404,
  FORBIDDEN: 403,
  INVALID_TRANSITION: 409,
  SHIFT_FULL: 409,
  ALREADY_ASSIGNED: 409,
  OUTSIDE_WINDOW: 422,
};

/** An expected business-rule failure. Safe to show to the user. */
export class DomainError extends Error {
  readonly status: number;
  constructor(
    readonly code: DomainErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "DomainError";
    this.status = HTTP_STATUS[code];
  }
}

export function isDomainError(err: unknown): err is DomainError {
  return err instanceof DomainError;
}
