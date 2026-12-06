import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import {
  DEFAULT_APPROVAL_HIERARCHY,
  type ApprovalFlowConfig,
  type ApprovalFlowKey,
  type ApprovalHierarchy,
  type ApprovalWorkflowStatus,
} from "@/lib/settings/approval-types";

export {
  DEFAULT_APPROVAL_HIERARCHY,
  type ApprovalFlowConfig,
  type ApprovalFlowKey,
  type ApprovalHierarchy,
  type ApprovalWorkflowStatus,
} from "@/lib/settings/approval-types";

export {
  canActOnApprovalStep,
  canApproveAgentLeave,
  canDecideLeave,
  canEscalateLeaveToDirector,
  canEscalateWorkflowToDirector,
  canViewLeaveAsLeader,
  initialApprovalStatus,
  initialLeaveStatusForRequester,
  opsApprovalIsFinal,
  resolveApprovalStep,
  type ApprovalStep,
} from "@/lib/settings/approval-rules";

export const APPROVAL_HIERARCHY_KEY = "approvalHierarchy";

function asBool(value: unknown, fallback: boolean): boolean {
  if (typeof value === "boolean") return value;
  if (value === "true" || value === "1") return true;
  if (value === "false" || value === "0") return false;
  return fallback;
}

function asFlow(value: unknown, fallback: ApprovalFlowConfig): ApprovalFlowConfig {
  if (!value || typeof value !== "object" || Array.isArray(value)) return fallback;
  const row = value as Record<string, unknown>;
  return {
    requireOps: asBool(row.requireOps, fallback.requireOps),
    finalApprover: row.finalApprover === "OPS_LEADER" ? "OPS_LEADER" : "SCHEDULER",
  };
}

export async function getApprovalHierarchy(siteId: string): Promise<ApprovalHierarchy> {
  const row = await prisma.systemSetting.findUnique({
    where: { siteId_key: { siteId, key: APPROVAL_HIERARCHY_KEY } },
  });
  const value = row?.value;
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { ...DEFAULT_APPROVAL_HIERARCHY };
  }
  const raw = value as Record<string, unknown>;
  return {
    swap: asFlow(raw.swap, DEFAULT_APPROVAL_HIERARCHY.swap),
    leave: asFlow(raw.leave, DEFAULT_APPROVAL_HIERARCHY.leave),
    scheduleChange: asFlow(raw.scheduleChange, DEFAULT_APPROVAL_HIERARCHY.scheduleChange),
  };
}

export async function setApprovalHierarchy(
  siteId: string,
  hierarchy: ApprovalHierarchy,
  updatedById: string,
) {
  const value = hierarchy as unknown as Prisma.InputJsonValue;
  await prisma.systemSetting.upsert({
    where: { siteId_key: { siteId, key: APPROVAL_HIERARCHY_KEY } },
    create: {
      siteId,
      key: APPROVAL_HIERARCHY_KEY,
      value,
      updatedById,
    },
    update: {
      value,
      updatedById,
    },
  });
}
