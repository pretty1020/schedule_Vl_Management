"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requirePermission } from "@/lib/auth/guard";
import { writeAudit } from "@/lib/audit";
import { prisma } from "@/lib/db/prisma";
import {
  getApprovalHierarchy,
  setApprovalHierarchy,
  type ApprovalFlowConfig,
  type ApprovalHierarchy,
} from "@/lib/settings/approval";

const flowSchema = z.object({
  requireOps: z.enum(["true", "false"]),
  finalApprover: z.enum(["SCHEDULER", "OPS_LEADER"]),
});

function toFlow(raw: z.infer<typeof flowSchema>): ApprovalFlowConfig {
  return {
    requireOps: raw.requireOps === "true",
    finalApprover: raw.finalApprover,
  };
}

export async function saveApprovalHierarchyAction(formData: FormData) {
  const actor = await requirePermission("hierarchy:manage");
  if (actor.role !== "ADMIN" && actor.role !== "DIRECTOR") {
    throw new Error("Only Admin or Director+ can update the approval hierarchy.");
  }

  const hierarchy: ApprovalHierarchy = {
    swap: toFlow(
      flowSchema.parse({
        requireOps: String(formData.get("swapRequireOps") ?? ""),
        finalApprover: String(formData.get("swapFinalApprover") ?? ""),
      }),
    ),
    leave: toFlow(
      flowSchema.parse({
        requireOps: String(formData.get("leaveRequireOps") ?? ""),
        finalApprover: String(formData.get("leaveFinalApprover") ?? ""),
      }),
    ),
    scheduleChange: toFlow(
      flowSchema.parse({
        requireOps: String(formData.get("scheduleChangeRequireOps") ?? ""),
        finalApprover: String(formData.get("scheduleChangeFinalApprover") ?? ""),
      }),
    ),
  };

  await setApprovalHierarchy(actor.siteId, hierarchy, actor.id);
  const saved = await getApprovalHierarchy(actor.siteId);

  await writeAudit(prisma, {
    actorId: actor.id,
    actorRole: actor.role,
    action: "APPROVAL_HIERARCHY_UPDATED",
    entityType: "SystemSetting",
    entityId: actor.siteId,
    siteId: actor.siteId,
    after: saved,
  });

  revalidatePath("/admin/approval-flow");
  revalidatePath("/console/approval-flow");
  revalidatePath("/console/swap-rules");
  revalidatePath("/guide");
  revalidatePath("/console/queue");
  const home =
    actor.role === "ADMIN" ? "/admin/approval-flow" : "/console/approval-flow";
  redirect(
    `${home}?saved=1&leaveOps=${saved.leave.requireOps ? "1" : "0"}&swapOps=${saved.swap.requireOps ? "1" : "0"}&changeOps=${saved.scheduleChange.requireOps ? "1" : "0"}`,
  );
}
