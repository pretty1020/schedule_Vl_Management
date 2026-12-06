export type LeaveErrorCode =
  | "INVALID_INPUT"
  | "USER_NOT_FOUND"
  | "USER_INACTIVE"
  | "LEAVE_TYPE_UNAVAILABLE"
  | "POLICY_NOT_FOUND"
  | "BLACKOUT"
  | "HOLIDAY"
  | "NO_SHIFT"
  | "SHIFT_NOT_ELIGIBLE"
  | "INSUFFICIENT_NOTICE"
  | "DATE_CONFLICT"
  | "NO_ALLOCATION"
  | "NO_SLOTS"
  | "INSUFFICIENT_BALANCE"
  | "BALANCE_NOT_FOUND"
  | "NOT_FOUND"
  | "FORBIDDEN"
  | "INVALID_STATE"
  | "TOO_LATE_TO_CANCEL"
  | "DATE_PASSED"
  | "IDEMPOTENCY_CONFLICT";

export type LeaveViolation = {
  date?: string;
  code: LeaveErrorCode;
  message: string;
};

export class LeaveError extends Error {
  readonly code: LeaveErrorCode;
  readonly violations: readonly LeaveViolation[];

  constructor(code: LeaveErrorCode, message: string, violations: readonly LeaveViolation[] = []) {
    super(message);
    this.name = "LeaveError";
    this.code = code;
    this.violations = violations;
  }

  static fromViolations(violations: readonly LeaveViolation[]): LeaveError {
    const first = violations[0];
    if (!first) return new LeaveError("INVALID_INPUT", "Leave request is invalid.");
    const message =
      violations.length === 1
        ? first.message
        : `${violations.length} dates cannot be requested: ${violations
            .map((v) => (v.date ? `${v.date} (${v.message})` : v.message))
            .join("; ")}`;
    return new LeaveError(first.code, message, violations);
  }
}

export function isLeaveError(error: unknown): error is LeaveError {
  return error instanceof LeaveError;
}
