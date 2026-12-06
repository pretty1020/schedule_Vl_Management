"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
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
import { enqueueNotification } from "@/lib/notifications/send";
import {
  compareOuWeek,
  findAlternateOuBatchId,
  findBaselineOuBatchId,
  summarizeOuForDate,
} from "@/lib/staffing/ou-summary";
import { zonedDateTimeToUtc } from "@/lib/time/timezone";

function revalidateScheduleChangePaths() {
  revalidatePath("/schedule-changes");
  revalidatePath("/console/schedule-changes");
  revalidatePath("/console/staffing");
  revalidatePath("/notifications");
  revalidatePath("/schedule");
}

export async function requestScheduleChangeAction(formData: FormData) {
  const actor = await requirePermission("swap:request");
  const parsed = z
    .object({
      assignmentId: z.string().min(1),
      proposedType: z.enum(["WORK", "RDO", "HOLIDAY", "LEAVE"]),
      proposedBucket: z.enum(["OPENER", "MID", "CLOSER", "NONE"]),
      proposedStart: z.string().optional(),
      proposedEnd: z.string().optional(),
      reason: z.string().min(3).max(500),
    })
    .parse({
      assignmentId: formData.get("assignmentId"),
      proposedType: formData.get("proposedType"),
      proposedBucket: formData.get("proposedBucket") ?? "NONE",
      proposedStart: String(formData.get("proposedStart") ?? "") || undefined,
      proposedEnd: String(formData.get("proposedEnd") ?? "") || undefined,
      reason: formData.get("reason"),
    });

  const assignment = await prisma.shiftAssignment.findFirst({
    where: { id: parsed.assignmentId, userId: actor.id, voidedAt: null },
  });
  if (!assignment) throw new Error("Assignment not found.");

  const open = await prisma.scheduleChangeRequest.findFirst({
    where: {
      assignmentId: assignment.id,
      status: { in: ["PENDING", "AWAITING_OPS", "AWAITING_SCHEDULER"] },
    },
  });
  if (open) throw new Error("This shift already has an open schedule change request.");

  const hierarchy = await getApprovalHierarchy(actor.siteId);
  const status = initialApprovalStatus(hierarchy.scheduleChange);

  const beforeBatchId = await findBaselineOuBatchId({
    siteId: assignment.siteId,
    lobId: assignment.lobId,
    date: assignment.date,
  });
  const before = await summarizeOuForDate({
    siteId: assignment.siteId,
    lobId: assignment.lobId,
    date: assignment.date,
    preferBatchId: beforeBatchId,
    label: "before",
  });
  const afterBatchId = await findAlternateOuBatchId({
    siteId: assignment.siteId,
    lobId: assignment.lobId,
    date: assignment.date,
    excludeBatchId: beforeBatchId,
  });
  const after = await summarizeOuForDate({
    siteId: assignment.siteId,
    lobId: assignment.lobId,
    date: assignment.date,
    preferBatchId: afterBatchId,
    label: "after",
  });
  const week = await compareOuWeek({
    siteId: assignment.siteId,
    lobId: assignment.lobId,
    focusDate: assignment.date,
  });

  const dateKey = assignment.date.toISOString().slice(0, 10);
  const proposedStart =
    parsed.proposedType === "WORK" && parsed.proposedStart
      ? zonedDateTimeToUtc(dateKey, parsed.proposedStart)
      : null;
  const proposedEnd =
    parsed.proposedType === "WORK" && parsed.proposedEnd
      ? zonedDateTimeToUtc(dateKey, parsed.proposedEnd)
      : null;

  const created = await prisma.$transaction(async (tx) => {
    const row = await tx.scheduleChangeRequest.create({
      data: {
        siteId: assignment.siteId,
        lobId: assignment.lobId,
        teamId: assignment.teamId,
        requesterId: actor.id,
        assignmentId: assignment.id,
        proposedType: parsed.proposedType,
        proposedBucket: parsed.proposedType === "WORK" ? parsed.proposedBucket : "NONE",
        proposedStart,
        proposedEnd,
        reason: parsed.reason,
        status,
        beforeOuSummary: { ...before, weekStart: week.weekStart, weekEnd: week.weekEnd },
        afterOuSummary: {
          ...after,
          weekStart: week.weekStart,
          weekEnd: week.weekEnd,
          weekVarianceDelta: week.days.reduce(
            (sum, day) => sum + (day.afterTotalVariance - day.beforeTotalVariance),
            0,
          ),
        },
      },
    });
    await writeAudit(tx, {
      actorId: actor.id,
      actorRole: actor.role,
      action: "SCHEDULE_CHANGE_REQUESTED",
      entityType: "ScheduleChangeRequest",
      entityId: row.id,
      siteId: actor.siteId,
      lobId: assignment.lobId,
      reason: parsed.reason,
    });
    return row;
  });

  const schedulers = await prisma.user.findMany({
    where: {
      siteId: actor.siteId,
      role: { in: hierarchy.scheduleChange.requireOps ? ["OPS_LEADER", "SCHEDULER"] : ["SCHEDULER"] },
      status: "ACTIVE",
      deletedAt: null,
    },
    select: { id: true },
    take: 8,
  });
  for (const user of schedulers) {
    await enqueueNotification({
      userId: user.id,
      template: "schedule_change.requested",
      subject: "Schedule change request",
      body: `${actor.name} requested a schedule change for ${dateKey}. Review before/after OU staffing in console.`,
      entityType: "ScheduleChangeRequest",
      entityId: created.id,
      idempotencyKey: `schedule-change-${created.id}-${user.id}`,
      channel: "IN_APP",
    });
  }

  revalidateScheduleChangePaths();
}

export async function escalateScheduleChangeToDirectorAction(formData: FormData) {
  const actor = await requirePermission("schedule:upload");
  if (!canEscalateWorkflowToDirector(actor.role) || !hasPermission(actor.role, "leave:escalate")) {
    throw new Error("Only Scheduling can escalate schedule changes to Director+.");
  }
  const parsed = z
    .object({
      requestId: z.string().min(1),
      decisionNote: z.string().min(1).max(500),
    })
    .parse({
      requestId: formData.get("requestId"),
      decisionNote: formData.get("decisionNote"),
    });

  const request = await prisma.scheduleChangeRequest.findUniqueOrThrow({
    where: { id: parsed.requestId },
  });
  if (request.status !== "AWAITING_SCHEDULER" && request.status !== "PENDING") {
    throw new Error("Only scheduler-stage changes can be escalated to Director+.");
  }

  await prisma.$transaction(async (tx) => {
    await tx.scheduleChangeRequest.update({
      where: { id: request.id },
      data: { status: "AWAITING_DIRECTOR", decisionNote: parsed.decisionNote },
    });
    await writeAudit(tx, {
      actorId: actor.id,
      actorRole: actor.role,
      action: "SCHEDULE_CHANGE_ESCALATED_DIRECTOR",
      entityType: "ScheduleChangeRequest",
      entityId: request.id,
      siteId: request.siteId,
      lobId: request.lobId,
      reason: parsed.decisionNote,
    });
  });

  const directors = await prisma.user.findMany({
    where: {
      siteId: request.siteId,
      status: "ACTIVE",
      deletedAt: null,
      role: { in: ["DIRECTOR", "WFM_LEADER", "ADMIN"] },
    },
    select: { id: true },
  });
  await Promise.all([
    enqueueNotification({
      userId: request.requesterId,
      template: "schedule_change.decided",
      subject: "Schedule change escalated",
      body: "Scheduling sent your change to Director+ for tight staffing / special review.",
      entityType: "ScheduleChangeRequest",
      entityId: request.id,
      idempotencyKey: `sch-escalated-agent-${request.id}`,
      channel: "IN_APP",
    }),
    ...directors.map((row) =>
      enqueueNotification({
        userId: row.id,
        template: "approver-reminder",
        subject: "Schedule change needs Director+",
        body: parsed.decisionNote,
        entityType: "ScheduleChangeRequest",
        entityId: request.id,
        idempotencyKey: `sch-escalated-dir-${request.id}-${row.id}`,
        channel: "IN_APP",
      }),
    ),
  ]);

  revalidateScheduleChangePaths();
}

export async function decideScheduleChangeAction(formData: FormData) {
  const actor = await requireUser();
  const parsed = z
    .object({
      requestId: z.string().min(1),
      decision: z.enum(["APPROVED", "REJECTED"]),
      decisionNote: z.string().min(1).max(500),
    })
    .parse({
      requestId: formData.get("requestId"),
      decision: formData.get("decision"),
      decisionNote: formData.get("decisionNote"),
    });

  const request = await prisma.scheduleChangeRequest.findUniqueOrThrow({
    where: { id: parsed.requestId },
    include: { assignment: true },
  });
  const hierarchy = await getApprovalHierarchy(request.siteId);
  const step = resolveApprovalStep(request.status, hierarchy.scheduleChange);
  if (!step) {
    throw new Error("This request is not waiting for approval.");
  }
  if (!canActOnApprovalStep(actor.role, hierarchy.scheduleChange, request.status)) {
    throw new Error(
      step === "ops"
        ? "Only Operations can approve at this step."
        : step === "director"
          ? "Only Director+ can clear this escalated change."
          : `This request is waiting for ${hierarchy.scheduleChange.finalApprover} final approval.`,
    );
  }

  if (step === "ops") {
    await requirePermission("leave:decide");
  } else if (step === "director") {
    await requirePermission("leave:director");
  } else if (hierarchy.scheduleChange.finalApprover === "SCHEDULER") {
    await requirePermission("schedule:upload");
  } else {
    await requirePermission("leave:decide");
  }

  const isOpsAdvance =
    step === "ops" && parsed.decision === "APPROVED" && !opsApprovalIsFinal(hierarchy.scheduleChange);
  const isDirectorAdvance = step === "director" && parsed.decision === "APPROVED";

  await prisma.$transaction(async (tx) => {
    if (parsed.decision === "REJECTED") {
      await tx.scheduleChangeRequest.update({
        where: { id: request.id },
        data: {
          status: "REJECTED",
          decisionById: actor.id,
          decisionNote: parsed.decisionNote,
          decisionAt: new Date(),
        },
      });
      await writeAudit(tx, {
        actorId: actor.id,
        actorRole: actor.role,
        action: "SCHEDULE_CHANGE_REJECTED",
        entityType: "ScheduleChangeRequest",
        entityId: request.id,
        siteId: request.siteId,
        lobId: request.lobId,
        reason: parsed.decisionNote,
      });
      return;
    }

    if (isOpsAdvance || isDirectorAdvance) {
      await tx.scheduleChangeRequest.update({
        where: { id: request.id },
        data: { status: "AWAITING_SCHEDULER", decisionNote: parsed.decisionNote },
      });
      await writeAudit(tx, {
        actorId: actor.id,
        actorRole: actor.role,
        action: isDirectorAdvance ? "SCHEDULE_CHANGE_DIRECTOR_APPROVED" : "SCHEDULE_CHANGE_OPS_APPROVED",
        entityType: "ScheduleChangeRequest",
        entityId: request.id,
        siteId: request.siteId,
        lobId: request.lobId,
        reason: parsed.decisionNote,
      });
      return;
    }

    await tx.shiftAssignment.update({
      where: { id: request.assignmentId },
      data: {
        shiftType: request.proposedType,
        bucket: request.proposedBucket,
        shiftStart: request.proposedStart,
        shiftEnd: request.proposedEnd,
        source: "MANUAL",
        notes: `Schedule change ${request.id}: ${parsed.decisionNote}`,
      },
    });
    await tx.scheduleChangeRequest.update({
      where: { id: request.id },
      data: {
        status: "APPROVED",
        decisionById: actor.id,
        decisionNote: parsed.decisionNote,
        decisionAt: new Date(),
      },
    });
    await writeAudit(tx, {
      actorId: actor.id,
      actorRole: actor.role,
      action: "SCHEDULE_CHANGE_APPROVED",
      entityType: "ScheduleChangeRequest",
      entityId: request.id,
      siteId: request.siteId,
      lobId: request.lobId,
      reason: parsed.decisionNote,
      after: {
        finalApprover: hierarchy.scheduleChange.finalApprover,
      },
    });
  });

  if (parsed.decision === "APPROVED" && !isOpsAdvance && !isDirectorAdvance) {
    const { recomputeOuForLobDate } = await import("@/lib/staffing/recompute-ou");
    await recomputeOuForLobDate({
      siteId: request.siteId,
      lobId: request.lobId,
      date: request.assignment.date,
      actorId: actor.id,
      actorRole: actor.role,
      reason: `Schedule change ${request.id} approved`,
    });
  }

  await enqueueNotification({
    userId: request.requesterId,
    template: "schedule_change.decided",
    subject: "Schedule change update",
    body:
      parsed.decision === "REJECTED"
        ? `Rejected: ${parsed.decisionNote}`
        : isOpsAdvance
          ? "Ops approved. Scheduler will review next."
          : isDirectorAdvance
            ? "Director+ cleared this change. Scheduling will finish approval."
            : "Approved. Your schedule and weekly staffing were updated.",
    entityType: "ScheduleChangeRequest",
    entityId: request.id,
    idempotencyKey: `schedule-change-decide-${request.id}-${request.status}-${parsed.decision}`,
    channel: "IN_APP",
  });

  revalidateScheduleChangePaths();
}
