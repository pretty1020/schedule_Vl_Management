"use server";

import { createHash, randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requirePermission } from "@/lib/auth/guard";
import { prisma } from "@/lib/db/prisma";
import { writeAudit } from "@/lib/audit";
import { applyVacationLeave, cancelLeaveRequest, decideLeaveRequest } from "@/lib/leave";
import { isLeaveError } from "@/lib/leave/errors";
import { leaveSlotSnapshotsForDates } from "@/lib/leave/availability-snapshot";
import { revalidateLeavePaths } from "@/lib/leave/revalidate";
import { enqueueNotification } from "@/lib/notifications/send";
import { isDirectorPlus } from "@/lib/auth/permissions";
import {
  canDecideLeave,
  canEscalateLeaveToDirector,
  getApprovalHierarchy,
  initialApprovalStatus,
  opsApprovalIsFinal,
  resolveApprovalStep,
} from "@/lib/settings/approval";

function availabilityRedirect(tone: "ok" | "error", message: string): never {
  redirect(`/availability?status=${tone}&message=${encodeURIComponent(message)}`);
}

export async function applyLeaveAction(formData: FormData): Promise<void> {
  const user = await requirePermission("leave:apply");
  const dates = String(formData.get("dates") ?? "")
    .split(/[\s,]+/)
    .map((value) => value.trim())
    .filter(Boolean);
  const reason = String(formData.get("reason") ?? "").trim() || undefined;

  let okMessage = "";
  try {
    const parsed = z
      .object({
        dates: z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).min(1),
        reason: z.string().max(500).optional(),
      })
      .parse({ dates, reason });

    const sorted = [...parsed.dates].sort();
    const stamp = createHash("sha256").update(`${Date.now()}`).digest("hex").slice(0, 8);
    const result = await applyVacationLeave({
      userId: user.id,
      dates: sorted,
      reason: parsed.reason,
      idempotencyKey: `ui:${user.id}:vl:${sorted.join(",")}:${stamp}:${randomUUID().slice(0, 8)}`,
    });

    await enqueueNotification({
      userId: user.id,
      template: "vl-received",
      subject: "We received your vacation leave request",
      body: `Your request ${result.request.id} was submitted.`,
      entityType: "LeaveRequest",
      entityId: result.request.id,
      idempotencyKey: `vl-received:${result.request.id}`,
      channel: "IN_APP",
    });

    if (result.request.status === "AWAITING_SUPERVISOR") {
      const requester = await prisma.user.findUnique({
        where: { id: user.id },
        select: { supervisorId: true, name: true },
      });
      if (requester?.supervisorId) {
        await enqueueNotification({
          userId: requester.supervisorId,
          template: "approver-reminder",
          subject: "Staff VL waiting for your approval",
          body: `${requester.name} submitted vacation leave that needs your supervisor approval.`,
          entityType: "LeaveRequest",
          entityId: result.request.id,
          idempotencyKey: `vl-supervisor:${result.request.id}`,
          channel: "IN_APP",
        });
      }
      okMessage = `Request submitted (${sorted.length} day${sorted.length === 1 ? "" : "s"}) — routed to your supervisor.`;
    } else {
      okMessage = `Request submitted (${sorted.length} day${sorted.length === 1 ? "" : "s"}).`;
    }
  } catch (error) {
    if (error instanceof z.ZodError) {
      availabilityRedirect("error", "Select at least one valid calendar date.");
    }
    if (isLeaveError(error)) {
      availabilityRedirect("error", error.message);
    }
    throw error;
  }

  revalidateLeavePaths();
  availabilityRedirect("ok", okMessage);
}

export async function cancelLeaveAction(formData: FormData): Promise<void> {
  const user = await requirePermission("leave:cancel:own");
  const requestId = String(formData.get("requestId") ?? "");
  await cancelLeaveRequest({ userId: user.id, requestId });
  revalidateLeavePaths();
}

export async function escalateLeaveToDirectorAction(formData: FormData): Promise<void> {
  const actor = await requirePermission("leave:escalate");
  if (!canEscalateLeaveToDirector(actor.role)) {
    throw new Error("Only Scheduling can escalate leave to Director+.");
  }
  const parsed = z
    .object({
      requestId: z.string().min(1),
      decisionNote: z.string().min(3).max(500),
    })
    .parse({
      requestId: formData.get("requestId"),
      decisionNote: formData.get("decisionNote"),
    });

  const request = await prisma.leaveRequest.findUniqueOrThrow({
    where: { id: parsed.requestId },
    select: { id: true, siteId: true, lobId: true, status: true, userId: true },
  });
  if (request.status !== "AWAITING_SCHEDULER" && request.status !== "PENDING") {
    throw new Error("Only requests waiting for Scheduling can be sent to Director+.");
  }

  await prisma.$transaction(async (tx) => {
    await tx.leaveRequest.update({
      where: { id: request.id },
      data: {
        status: "AWAITING_DIRECTOR",
        escalatedAt: new Date(),
        decisionNote: parsed.decisionNote,
      },
    });
    await writeAudit(tx, {
      actorId: actor.id,
      actorRole: actor.role,
      action: "LEAVE_ESCALATED_DIRECTOR",
      entityType: "LeaveRequest",
      entityId: request.id,
      siteId: request.siteId,
      lobId: request.lobId,
      reason: parsed.decisionNote,
    });
  });

  const directors = await prisma.user.findMany({
    where: {
      siteId: request.siteId,
      role: { in: ["DIRECTOR", "WFM_LEADER", "ADMIN"] },
      status: "ACTIVE",
      deletedAt: null,
    },
    select: { id: true },
  });
  await Promise.all([
    enqueueNotification({
      userId: request.userId,
      template: "vl-escalated",
      subject: "Leave sent to Director+",
      body: "Scheduling escalated your leave for Director+ review.",
      entityType: "LeaveRequest",
      entityId: request.id,
      idempotencyKey: `vl-escalated-agent-${request.id}`,
      channel: "IN_APP",
    }),
    ...directors.map((row) =>
      enqueueNotification({
        userId: row.id,
        template: "vl-escalated",
        subject: "Leave needs Director+ review",
        body: parsed.decisionNote,
        entityType: "LeaveRequest",
        entityId: request.id,
        idempotencyKey: `vl-escalated-dir-${request.id}-${row.id}`,
        channel: "IN_APP",
      }),
    ),
  ]);

  revalidateLeavePaths();
}

export async function decideLeaveAction(formData: FormData): Promise<void> {
  const actor = await requirePermission("leave:decide");
  const parsed = z
    .object({
      requestId: z.string().min(1),
      decision: z.enum(["APPROVED", "REJECTED"]),
      decisionNote: z.string().min(1).max(500),
      needsOverride: z.enum(["0", "1"]).optional(),
      overrideReason: z.string().max(500).optional(),
    })
    .parse({
      requestId: formData.get("requestId"),
      decision: formData.get("decision"),
      decisionNote: formData.get("decisionNote"),
      needsOverride: formData.get("needsOverride") ? String(formData.get("needsOverride")) : undefined,
      overrideReason: String(formData.get("overrideReason") ?? "") || undefined,
    });

  const existing = await prisma.leaveRequest.findUniqueOrThrow({
    where: { id: parsed.requestId },
    include: {
      dates: { select: { date: true, bucket: true, allocationId: true, status: true } },
      user: { select: { supervisorId: true, name: true, role: true } },
    },
  });
  const hierarchy = await getApprovalHierarchy(existing.siteId);
  if (!canDecideLeave(actor.role, hierarchy, existing.status, existing.user.role)) {
    throw new Error(
      existing.user.role === "AGENT"
        ? "Agent vacation leave can only be approved by Scheduling or WFM."
        : "You cannot decide leave at this step.",
    );
  }

  const step = resolveApprovalStep(existing.status, hierarchy.leave);
  if (step === "supervisor") {
    if (existing.user.role === "AGENT") {
      throw new Error("Agent leave does not use the supervisor approval step.");
    }
    const isAssignedSupervisor = existing.user.supervisorId === actor.id;
    if (!isAssignedSupervisor && !isDirectorPlus(actor.role) && actor.role !== "ADMIN") {
      throw new Error("Only the requester's immediate supervisor can decide at this step.");
    }
  }

  if (existing.user.role === "AGENT" && step === "ops") {
    throw new Error("Operations cannot approve agent vacation leave.");
  }

  const snapshots = await leaveSlotSnapshotsForDates(existing.dates);
  const requiresOverride = snapshots.some((row) => row.needsOverride || row.remaining <= 0 && existing.status === "WAITLISTED");

  if (parsed.decision === "APPROVED" && requiresOverride) {
    if (parsed.needsOverride !== "1" || !parsed.overrideReason?.trim()) {
      throw new Error("No leave slots left for one or more days. Check Override and enter a reason.");
    }
  }

  // Supervisor step (non-agent only): advance into Ops (optional) or Scheduling.
  if (step === "supervisor" && parsed.decision === "APPROVED") {
    const nextStatus = initialApprovalStatus(hierarchy.leave);
    await prisma.$transaction(async (tx) => {
      await tx.leaveRequest.update({
        where: { id: existing.id },
        data: {
          status: nextStatus,
          decisionNote: parsed.decisionNote,
          needsOverride: parsed.needsOverride === "1",
          overrideReason: parsed.overrideReason?.trim() || null,
        },
      });
      await writeAudit(tx, {
        actorId: actor.id,
        actorRole: actor.role,
        action: "LEAVE_SUPERVISOR_APPROVED",
        entityType: "LeaveRequest",
        entityId: existing.id,
        siteId: existing.siteId,
        lobId: existing.lobId,
        reason: parsed.decisionNote,
      });
    });
    await enqueueNotification({
      userId: existing.userId,
      template: "vl-ops-approved",
      subject: "Supervisor cleared your leave",
      body: `Your supervisor approved. Next step: ${nextStatus === "AWAITING_OPS" ? "Operations" : "Scheduling"}.`,
      entityType: "LeaveRequest",
      entityId: existing.id,
      idempotencyKey: `vl-supervisor-ok-${existing.id}`,
      channel: "IN_APP",
    });
    revalidateLeavePaths();
    return;
  }

  // Director step: approve returns request to Scheduling for final apply (unless reject).
  if (step === "director" && parsed.decision === "APPROVED") {
    await prisma.$transaction(async (tx) => {
      await tx.leaveRequest.update({
        where: { id: existing.id },
        data: {
          status: "AWAITING_SCHEDULER",
          directorApproved: true,
          decisionNote: parsed.decisionNote,
          needsOverride: parsed.needsOverride === "1",
          overrideReason: parsed.overrideReason?.trim() || null,
        },
      });
      await writeAudit(tx, {
        actorId: actor.id,
        actorRole: actor.role,
        action: "LEAVE_DIRECTOR_APPROVED",
        entityType: "LeaveRequest",
        entityId: existing.id,
        siteId: existing.siteId,
        lobId: existing.lobId,
        reason: parsed.decisionNote,
      });
    });
    await enqueueNotification({
      userId: existing.userId,
      template: "vl-director-approved",
      subject: "Director+ cleared your leave",
      body: "Director+ approved. Scheduling will finish the request.",
      entityType: "LeaveRequest",
      entityId: existing.id,
      idempotencyKey: `vl-director-${existing.id}`,
      channel: "IN_APP",
    });
    revalidateLeavePaths();
    return;
  }

  const isOpsAdvance =
    parsed.decision === "APPROVED" && step === "ops" && !opsApprovalIsFinal(hierarchy.leave);

  if (isOpsAdvance) {
    await prisma.$transaction(async (tx) => {
      await tx.leaveRequest.update({
        where: { id: existing.id },
        data: {
          status: "AWAITING_SCHEDULER",
          decisionNote: parsed.decisionNote,
          needsOverride: parsed.needsOverride === "1",
          overrideReason: parsed.overrideReason?.trim() || null,
        },
      });
      await writeAudit(tx, {
        actorId: actor.id,
        actorRole: actor.role,
        action: "LEAVE_OPS_APPROVED",
        entityType: "LeaveRequest",
        entityId: existing.id,
        siteId: existing.siteId,
        reason: parsed.decisionNote,
      });
    });

    await enqueueNotification({
      userId: existing.userId,
      template: "vl-ops-approved",
      subject: "Operations approved your vacation leave",
      body: "Operations approved your request. Scheduling will make the final decision.",
      entityType: "LeaveRequest",
      entityId: existing.id,
      idempotencyKey: `vl-ops:${existing.id}`,
      channel: "IN_APP",
    });

    revalidateLeavePaths();
    return;
  }

  if (parsed.needsOverride === "1" && parsed.overrideReason?.trim()) {
    await prisma.leaveRequest.update({
      where: { id: existing.id },
      data: {
        needsOverride: true,
        overrideReason: parsed.overrideReason.trim(),
      },
    });
  }

  const result = await decideLeaveRequest({
    decisionById: actor.id,
    requestId: parsed.requestId,
    decision: parsed.decision === "APPROVED" ? "APPROVE" : "REJECT",
    note: parsed.decisionNote,
  });

  if (parsed.decision === "APPROVED") {
    const { recomputeOuForLobDate } = await import("@/lib/staffing/recompute-ou");
    const dates = await prisma.leaveRequestDate.findMany({
      where: { requestId: result.request.id, status: "APPROVED" },
      select: { date: true },
    });
    const uniqueDays = [...new Map(dates.map((row) => [row.date.toISOString(), row.date])).values()];
    for (const date of uniqueDays) {
      await recomputeOuForLobDate({
        siteId: result.request.siteId,
        lobId: result.request.lobId,
        date,
        actorId: actor.id,
        actorRole: actor.role,
        reason: `Leave ${result.request.id} approved`,
      });
    }
  }

  await enqueueNotification({
    userId: result.request.userId,
    template: parsed.decision === "APPROVED" ? "vl-approved" : "vl-rejected",
    subject: parsed.decision === "APPROVED" ? "Vacation leave approved" : "Vacation leave not approved",
    body: parsed.decisionNote,
    entityType: "LeaveRequest",
    entityId: result.request.id,
    idempotencyKey: `vl-decision:${result.request.id}:${parsed.decision}`,
    channel: "IN_APP",
  });

  revalidateLeavePaths();
}
