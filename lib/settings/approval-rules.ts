import { isDirectorPlus, isOpsRole } from "@/lib/auth/permissions";
import type { ApprovalFlowConfig, ApprovalHierarchy } from "@/lib/settings/approval-types";

export type ApprovalStep = "supervisor" | "ops" | "final" | "director" | null;

export function initialApprovalStatus(flow: ApprovalFlowConfig): "AWAITING_OPS" | "AWAITING_SCHEDULER" {
  return flow.requireOps ? "AWAITING_OPS" : "AWAITING_SCHEDULER";
}

/** Agent VL always routes to Scheduling / WFM — never an Ops decision step. */
export function initialLeaveStatusForRequester(
  requesterRole: string,
  flow: ApprovalFlowConfig,
  hasSupervisor: boolean,
): "AWAITING_SUPERVISOR" | "AWAITING_OPS" | "AWAITING_SCHEDULER" {
  if (requesterRole === "AGENT") return "AWAITING_SCHEDULER";
  if (hasSupervisor) return "AWAITING_SUPERVISOR";
  return initialApprovalStatus(flow);
}

export function opsApprovalIsFinal(flow: ApprovalFlowConfig): boolean {
  return flow.finalApprover === "OPS_LEADER";
}

export function resolveApprovalStep(status: string, flow: ApprovalFlowConfig): ApprovalStep {
  if (status === "AWAITING_SUPERVISOR") return "supervisor";
  if (status === "AWAITING_DIRECTOR") return "director";
  if (status === "AWAITING_OPS") return "ops";
  if (status === "AWAITING_SCHEDULER") return "final";
  if (status === "PENDING") return flow.requireOps ? "ops" : "final";
  if (status === "WAITLISTED") return "final";
  return null;
}

/** Scheduling / WFM (and Admin) own agent VL decisions. */
export function canApproveAgentLeave(role: string): boolean {
  return role === "SCHEDULER" || role === "WFM_LEADER" || role === "ADMIN";
}

export function canActOnApprovalStep(
  role: string,
  flow: ApprovalFlowConfig,
  status: string,
  requesterRole?: string,
): boolean {
  if (role === "ADMIN" || role === "WFM_LEADER") return true;
  const step = resolveApprovalStep(status, flow);
  if (!step) return false;

  if (requesterRole === "AGENT") {
    if (step === "director") return isDirectorPlus(role);
    if (step === "ops" || step === "supervisor") return false;
    return canApproveAgentLeave(role);
  }

  if (step === "supervisor") return true;
  if (step === "ops") return isOpsRole(role);
  if (step === "director") return isDirectorPlus(role);
  if (flow.finalApprover === "OPS_LEADER") return isOpsRole(role);
  return role === "SCHEDULER" || role === "WFM_LEADER";
}

export function canDecideLeave(
  role: string,
  hierarchy: ApprovalHierarchy,
  status?: string,
  requesterRole?: string,
): boolean {
  if (role === "ADMIN" || role === "WFM_LEADER") return true;
  const flow = hierarchy.leave;

  if (requesterRole === "AGENT") {
    if (status === "AWAITING_DIRECTOR") return isDirectorPlus(role);
    return canApproveAgentLeave(role);
  }

  if (status) return canActOnApprovalStep(role, flow, status, requesterRole);

  if (flow.requireOps && isOpsRole(role)) return true;
  if (isDirectorPlus(role)) return true;
  if (flow.finalApprover === "SCHEDULER") return role === "SCHEDULER" || role === "WFM_LEADER";
  return isOpsRole(role);
}

export function canEscalateLeaveToDirector(role: string): boolean {
  return role === "SCHEDULER" || role === "WFM_LEADER" || role === "ADMIN";
}

export function canEscalateWorkflowToDirector(role: string): boolean {
  return canEscalateLeaveToDirector(role);
}

export function canViewLeaveAsLeader(input: {
  actorId: string;
  actorRole: string;
  actorTeamId?: string | null;
  actorIsTeamLead?: boolean;
  requester: {
    id: string;
    supervisorId?: string | null;
    teamId?: string | null;
  };
}): boolean {
  if (input.actorRole === "ADMIN" || input.actorRole === "WFM_LEADER" || input.actorRole === "SCHEDULER") {
    return true;
  }
  if (input.requester.supervisorId === input.actorId) return true;
  if (
    input.actorIsTeamLead &&
    input.actorTeamId &&
    input.requester.teamId &&
    input.actorTeamId === input.requester.teamId
  ) {
    return true;
  }
  if (isOpsRole(input.actorRole)) return true;
  return false;
}
