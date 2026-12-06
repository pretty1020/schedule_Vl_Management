"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { requirePermission, requireUser } from "@/lib/auth/guard";
import { writeAudit } from "@/lib/audit";
import { hasPermission } from "@/lib/auth/permissions";
import {
  canActOnApprovalStep,
  canEscalateWorkflowToDirector,
  getApprovalHierarchy,
  initialApprovalStatus,
  opsApprovalIsFinal,
  resolveApprovalStep,
} from "@/lib/settings/approval";
import { getSwapTeamScope, setSwapTeamScope, type SwapTeamScope } from "@/lib/settings/swap";
import { enqueueNotification } from "@/lib/notifications/send";

function revalidateSwapPaths() {
  revalidatePath("/swaps");
  revalidatePath("/console/queue");
  revalidatePath("/console/swap-rules");
  revalidatePath("/notifications");
  revalidatePath("/guide");
}

async function applySwapAssignments(
  tx: Prisma.TransactionClient,
  swap: {
    requesterAssignment: {
      id: string;
      shiftStart: Date | null;
      shiftEnd: Date | null;
      shiftType: "WORK" | "RDO" | "HOLIDAY" | "LEAVE";
      bucket: "OPENER" | "MID" | "CLOSER" | "NONE";
    };
    counterpartAssignment: {
      id: string;
      shiftStart: Date | null;
      shiftEnd: Date | null;
      shiftType: "WORK" | "RDO" | "HOLIDAY" | "LEAVE";
      bucket: "OPENER" | "MID" | "CLOSER" | "NONE";
    };
  },
) {
  const left = swap.requesterAssignment;
  const right = swap.counterpartAssignment;
  await tx.shiftAssignment.update({
    where: { id: left.id },
    data: {
      shiftStart: right.shiftStart,
      shiftEnd: right.shiftEnd,
      shiftType: right.shiftType,
      bucket: right.bucket,
      source: "SWAP",
    },
  });
  await tx.shiftAssignment.update({
    where: { id: right.id },
    data: {
      shiftStart: left.shiftStart,
      shiftEnd: left.shiftEnd,
      shiftType: left.shiftType,
      bucket: left.bucket,
      source: "SWAP",
    },
  });
}

export async function requestSwapAction(formData: FormData) {
  const actor = await requirePermission("swap:request");
  const parsed = z
    .object({
      counterpartId: z.string().min(1),
      requesterAssignmentId: z.string().min(1),
      counterpartAssignmentId: z.string().min(1),
      kind: z.enum(["SHIFT", "RDO"]),
      reason: z.string().max(500).optional(),
    })
    .parse({
      counterpartId: formData.get("counterpartId"),
      requesterAssignmentId: formData.get("requesterAssignmentId"),
      counterpartAssignmentId: formData.get("counterpartAssignmentId"),
      kind: formData.get("kind") ?? "SHIFT",
      reason: String(formData.get("reason") ?? "") || undefined,
    });

  const requesterAssignment = await prisma.shiftAssignment.findFirst({
    where: { id: parsed.requesterAssignmentId, userId: actor.id, voidedAt: null },
  });
  const counterpartAssignment = await prisma.shiftAssignment.findFirst({
    where: { id: parsed.counterpartAssignmentId, userId: parsed.counterpartId, voidedAt: null },
  });
  if (!requesterAssignment || !counterpartAssignment) {
    throw new Error("Assignments not found.");
  }
  if (requesterAssignment.lobId !== counterpartAssignment.lobId) {
    throw new Error("Swaps must stay inside the same LOB.");
  }

  const scope = await getSwapTeamScope(actor.siteId);
  if (scope === "SAME_TEAM" && requesterAssignment.teamId !== counterpartAssignment.teamId) {
    throw new Error("This site only allows swaps within the same team.");
  }

  const openHold = await prisma.swapAssignmentHold.findFirst({
    where: {
      assignmentId: { in: [requesterAssignment.id, counterpartAssignment.id] },
    },
  });
  if (openHold) {
    throw new Error("One of these shifts already has an open swap request.");
  }

  const swap = await prisma.$transaction(async (tx) => {
    const created = await tx.shiftSwapRequest.create({
      data: {
        siteId: actor.siteId,
        lobId: requesterAssignment.lobId,
        kind: parsed.kind,
        requesterId: actor.id,
        counterpartId: parsed.counterpartId,
        requesterAssignmentId: requesterAssignment.id,
        counterpartAssignmentId: counterpartAssignment.id,
        reason: parsed.reason,
        status: "PENDING",
      },
    });
    await tx.swapAssignmentHold.createMany({
      data: [
        { assignmentId: requesterAssignment.id, swapId: created.id },
        { assignmentId: counterpartAssignment.id, swapId: created.id },
      ],
    });
    await writeAudit(tx, {
      actorId: actor.id,
      actorRole: actor.role,
      action: "SWAP_REQUESTED",
      entityType: "ShiftSwapRequest",
      entityId: created.id,
      siteId: actor.siteId,
      lobId: requesterAssignment.lobId,
    });
    return created;
  });

  await enqueueNotification({
    userId: parsed.counterpartId,
    template: "swap.requested",
    subject: "Shift swap request",
    body: `${actor.name} requested a shift swap. Review it under Shift swaps.`,
    entityType: "ShiftSwapRequest",
    entityId: swap.id,
    idempotencyKey: `swap-requested-${swap.id}`,
    channel: "IN_APP",
  });

  revalidateSwapPaths();
}

export async function respondSwapAction(formData: FormData) {
  const actor = await requireUser();
  const parsed = z
    .object({
      swapId: z.string().min(1),
      response: z.enum(["ACCEPTED", "DECLINED"]),
      note: z.string().max(500).optional(),
    })
    .parse({
      swapId: formData.get("swapId"),
      response: formData.get("response"),
      note: String(formData.get("note") ?? "") || undefined,
    });

  const swap = await prisma.shiftSwapRequest.findUniqueOrThrow({ where: { id: parsed.swapId } });
  if (swap.counterpartId !== actor.id) {
    throw new Error("Only the counterpart can accept or decline this swap.");
  }
  if (swap.status !== "PENDING") {
    throw new Error("This swap is no longer waiting for your response.");
  }

  const hierarchy = await getApprovalHierarchy(swap.siteId);
  const nextStatus = initialApprovalStatus(hierarchy.swap);

  await prisma.$transaction(async (tx) => {
    if (parsed.response === "ACCEPTED") {
      await tx.shiftSwapRequest.update({
        where: { id: swap.id },
        data: { status: nextStatus },
      });
      await writeAudit(tx, {
        actorId: actor.id,
        actorRole: actor.role,
        action: "SWAP_COUNTERPART_ACCEPTED",
        entityType: "ShiftSwapRequest",
        entityId: swap.id,
        siteId: swap.siteId,
        lobId: swap.lobId,
        reason: parsed.note ?? nextStatus,
      });
      return;
    }

    await tx.shiftSwapRequest.update({
      where: { id: swap.id },
      data: {
        status: "REJECTED",
        decisionById: actor.id,
        decisionNote: parsed.note ?? "Declined by counterpart.",
        decisionAt: new Date(),
      },
    });
    await tx.swapAssignmentHold.deleteMany({ where: { swapId: swap.id } });
    await writeAudit(tx, {
      actorId: actor.id,
      actorRole: actor.role,
      action: "SWAP_COUNTERPART_DECLINED",
      entityType: "ShiftSwapRequest",
      entityId: swap.id,
      siteId: swap.siteId,
      lobId: swap.lobId,
      reason: parsed.note ?? "Declined by counterpart.",
    });
  });

  if (parsed.response === "ACCEPTED") {
    await enqueueNotification({
      userId: swap.requesterId,
      template: "swap.counterpart_accepted",
      subject: "Swap accepted by counterpart",
      body: `Your swap was accepted and is now ${nextStatus === "AWAITING_OPS" ? "with Operations" : "with Scheduling"}.`,
      entityType: "ShiftSwapRequest",
      entityId: swap.id,
      idempotencyKey: `swap-accepted-${swap.id}`,
      channel: "IN_APP",
    });
  }

  revalidateSwapPaths();
}

export async function escalateSwapToDirectorAction(formData: FormData) {
  const actor = await requirePermission("swap:decide");
  if (!canEscalateWorkflowToDirector(actor.role) || !hasPermission(actor.role, "leave:escalate")) {
    throw new Error("Only Scheduling can escalate swaps to Director+.");
  }
  const parsed = z
    .object({
      swapId: z.string().min(1),
      decisionNote: z.string().min(1).max(500),
    })
    .parse({
      swapId: formData.get("swapId"),
      decisionNote: formData.get("decisionNote"),
    });

  const swap = await prisma.shiftSwapRequest.findUniqueOrThrow({ where: { id: parsed.swapId } });
  if (swap.status !== "AWAITING_SCHEDULER" && swap.status !== "PENDING") {
    throw new Error("Only scheduler-stage swaps can be escalated to Director+.");
  }

  await prisma.$transaction(async (tx) => {
    await tx.shiftSwapRequest.update({
      where: { id: swap.id },
      data: { status: "AWAITING_DIRECTOR", decisionNote: parsed.decisionNote },
    });
    await writeAudit(tx, {
      actorId: actor.id,
      actorRole: actor.role,
      action: "SWAP_ESCALATED_DIRECTOR",
      entityType: "ShiftSwapRequest",
      entityId: swap.id,
      siteId: swap.siteId,
      lobId: swap.lobId,
      reason: parsed.decisionNote,
    });
  });

  const directors = await prisma.user.findMany({
    where: {
      siteId: swap.siteId,
      status: "ACTIVE",
      deletedAt: null,
      role: { in: ["DIRECTOR", "WFM_LEADER", "ADMIN"] },
    },
    select: { id: true },
  });
  await Promise.all([
    enqueueNotification({
      userId: swap.requesterId,
      template: "swap.decided",
      subject: "Swap escalated to Director+",
      body: "Scheduling sent your swap to Director+ for special / staffing review.",
      entityType: "ShiftSwapRequest",
      entityId: swap.id,
      idempotencyKey: `swap-escalated-agent-${swap.id}`,
      channel: "IN_APP",
    }),
    ...directors.map((row) =>
      enqueueNotification({
        userId: row.id,
        template: "approver-reminder",
        subject: "Swap needs Director+ review",
        body: parsed.decisionNote,
        entityType: "ShiftSwapRequest",
        entityId: swap.id,
        idempotencyKey: `swap-escalated-dir-${swap.id}-${row.id}`,
        channel: "IN_APP",
      }),
    ),
  ]);

  revalidateSwapPaths();
}

export async function decideSwapAction(formData: FormData) {
  const actor = await requirePermission("swap:decide");
  const parsed = z
    .object({
      swapId: z.string().min(1),
      decision: z.enum(["APPROVED", "REJECTED"]),
      decisionNote: z.string().min(1).max(500),
    })
    .parse({
      swapId: formData.get("swapId"),
      decision: formData.get("decision"),
      decisionNote: formData.get("decisionNote"),
    });

  const swap = await prisma.shiftSwapRequest.findUniqueOrThrow({
    where: { id: parsed.swapId },
    include: {
      requesterAssignment: true,
      counterpartAssignment: true,
    },
  });

  const hierarchy = await getApprovalHierarchy(swap.siteId);
  const step = resolveApprovalStep(swap.status, hierarchy.swap);
  if (!step) {
    throw new Error("This swap is not waiting for operations or scheduler approval.");
  }
  if (!canActOnApprovalStep(actor.role, hierarchy.swap, swap.status)) {
    throw new Error(
      step === "ops"
        ? "Operations must approve this swap before Scheduling."
        : step === "director"
          ? "Only Director+ can clear this escalated swap."
          : `This swap is waiting for ${hierarchy.swap.finalApprover} final approval.`,
    );
  }

  const isOpsAdvance =
    step === "ops" && parsed.decision === "APPROVED" && !opsApprovalIsFinal(hierarchy.swap);
  const isDirectorAdvance = step === "director" && parsed.decision === "APPROVED";

  await prisma.$transaction(async (tx) => {
    if (parsed.decision === "REJECTED") {
      await tx.shiftSwapRequest.update({
        where: { id: swap.id },
        data: {
          status: "REJECTED",
          decisionById: actor.id,
          decisionNote: parsed.decisionNote,
          decisionAt: new Date(),
        },
      });
      await tx.swapAssignmentHold.deleteMany({ where: { swapId: swap.id } });
      await writeAudit(tx, {
        actorId: actor.id,
        actorRole: actor.role,
        action: "SWAP_REJECTED",
        entityType: "ShiftSwapRequest",
        entityId: swap.id,
        siteId: swap.siteId,
        lobId: swap.lobId,
        reason: parsed.decisionNote,
      });
      return;
    }

    if (isOpsAdvance || isDirectorAdvance) {
      await tx.shiftSwapRequest.update({
        where: { id: swap.id },
        data: {
          status: "AWAITING_SCHEDULER",
          decisionNote: parsed.decisionNote,
        },
      });
      await writeAudit(tx, {
        actorId: actor.id,
        actorRole: actor.role,
        action: isDirectorAdvance ? "SWAP_DIRECTOR_APPROVED" : "SWAP_OPS_APPROVED",
        entityType: "ShiftSwapRequest",
        entityId: swap.id,
        siteId: swap.siteId,
        lobId: swap.lobId,
        reason: parsed.decisionNote,
      });
      return;
    }

    await applySwapAssignments(tx, swap);
    await tx.shiftSwapRequest.update({
      where: { id: swap.id },
      data: {
        status: "APPROVED",
        decisionById: actor.id,
        decisionNote: parsed.decisionNote,
        decisionAt: new Date(),
      },
    });
    await tx.swapAssignmentHold.deleteMany({ where: { swapId: swap.id } });
    await writeAudit(tx, {
      actorId: actor.id,
      actorRole: actor.role,
      action: "SWAP_APPROVED",
      entityType: "ShiftSwapRequest",
      entityId: swap.id,
      siteId: swap.siteId,
      lobId: swap.lobId,
      reason: parsed.decisionNote,
    });
  });

  await enqueueNotification({
    userId: swap.requesterId,
    template: "swap.decided",
    subject: "Shift swap update",
    body:
      parsed.decision === "REJECTED"
        ? `Your swap was rejected: ${parsed.decisionNote}`
        : isOpsAdvance
          ? "Operations approved your swap. Scheduling will make the final decision."
          : isDirectorAdvance
            ? "Director+ cleared your swap. Scheduling will finish approval."
            : "Your shift swap was approved and schedules were updated.",
    entityType: "ShiftSwapRequest",
    entityId: swap.id,
    idempotencyKey: `swap-decide-${swap.id}-${swap.status}-${parsed.decision}`,
    channel: "IN_APP",
  });

  revalidateSwapPaths();
}

export async function saveSwapTeamScopeAction(formData: FormData) {
  const actor = await requirePermission("schedule:upload");
  const scope = z.enum(["SAME_TEAM", "CROSS_TEAM"]).parse(formData.get("scope")) as SwapTeamScope;
  await setSwapTeamScope(actor.siteId, scope, actor.id);
  await writeAudit(prisma, {
    actorId: actor.id,
    actorRole: actor.role,
    action: "SWAP_TEAM_SCOPE_UPDATED",
    entityType: "SystemSetting",
    entityId: actor.siteId,
    siteId: actor.siteId,
    reason: scope,
  });
  revalidatePath("/console/swap-rules");
  revalidatePath("/swaps");
}
