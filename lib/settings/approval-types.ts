export type ApprovalFlowKey = "swap" | "leave" | "scheduleChange";

export type ApprovalFlowConfig = {
  /** When true, Ops must approve before the final scheduler step (staff/non-agent leave only). */
  requireOps: boolean;
  /** Final decision role after optional ops. */
  finalApprover: "SCHEDULER" | "OPS_LEADER";
};

export type ApprovalHierarchy = Record<ApprovalFlowKey, ApprovalFlowConfig>;

export const DEFAULT_APPROVAL_HIERARCHY: ApprovalHierarchy = {
  swap: { requireOps: true, finalApprover: "SCHEDULER" },
  leave: { requireOps: false, finalApprover: "SCHEDULER" },
  scheduleChange: { requireOps: false, finalApprover: "SCHEDULER" },
};

export type ApprovalWorkflowStatus =
  | "AWAITING_SUPERVISOR"
  | "AWAITING_OPS"
  | "AWAITING_SCHEDULER"
  | "AWAITING_DIRECTOR";
