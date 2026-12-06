"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { writeAudit } from "@/lib/audit";
import { requirePermission } from "@/lib/auth/guard";
import { prisma } from "@/lib/db/prisma";
import { enqueueNotification } from "@/lib/notifications/send";
import { recomputeOuForLobDate } from "@/lib/staffing/recompute-ou";
import { calendarDateKey, zonedDateTimeToUtc } from "@/lib/time/timezone";

function finish(tone: "ok" | "error", message: string, query = ""): never {
  redirect(
    `/console/edit-schedule?status=${tone}&message=${encodeURIComponent(message)}${query}`,
  );
}

async function notifyAgentAndLead(input: {
  agentId: string;
  teamId: string | null;
  supervisorId: string | null;
  subject: string;
  body: string;
  entityId: string;
}) {
  const leadIds = new Set<string>();
  if (input.supervisorId) leadIds.add(input.supervisorId);
  if (input.teamId) {
    const leads = await prisma.user.findMany({
      where: {
        teamId: input.teamId,
        status: "ACTIVE",
        deletedAt: null,
        OR: [{ isTeamLead: true }, { role: "OPS_LEADER" }],
      },
      select: { id: true },
    });
    for (const lead of leads) leadIds.add(lead.id);
  }
  leadIds.delete(input.agentId);

  const recipients = [input.agentId, ...leadIds];
  await Promise.all(
    recipients.map((userId) =>
      enqueueNotification({
        userId,
        template: "schedule.manual_update",
        subject: input.subject,
        body:
          userId === input.agentId
            ? input.body
            : `Team update: ${input.body}`,
        entityType: "ShiftAssignment",
        entityId: input.entityId,
        idempotencyKey: `manual-schedule-${input.entityId}-${userId}-${Date.now()}`,
        channel: "IN_APP",
      }),
    ),
  );
  return recipients.length;
}

export async function updateIndividualScheduleAction(formData: FormData): Promise<void> {
  const actor = await requirePermission("schedule:upload");
  const parsed = z
    .object({
      assignmentId: z.string().optional(),
      userId: z.string().min(1),
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      shiftType: z.enum(["WORK", "RDO", "HOLIDAY", "LEAVE"]),
      bucket: z.enum(["OPENER", "MID", "CLOSER", "NONE"]),
      start: z.string().optional(),
      end: z.string().optional(),
      note: z.string().max(500).optional(),
    })
    .parse({
      assignmentId: String(formData.get("assignmentId") ?? "") || undefined,
      userId: formData.get("userId"),
      date: formData.get("date"),
      shiftType: formData.get("shiftType"),
      bucket: formData.get("bucket") ?? "NONE",
      start: String(formData.get("start") ?? "") || undefined,
      end: String(formData.get("end") ?? "") || undefined,
      note: String(formData.get("note") ?? "") || undefined,
    });

  if (parsed.shiftType === "WORK" && (!parsed.start || !parsed.end)) {
    finish("error", "WORK shifts need a start and end time.");
  }

  const agent = await prisma.user.findFirst({
    where: {
      id: parsed.userId,
      siteId: actor.siteId,
      deletedAt: null,
      status: "ACTIVE",
    },
    select: {
      id: true,
      name: true,
      employeeId: true,
      siteId: true,
      lobId: true,
      teamId: true,
      supervisorId: true,
    },
  });
  if (!agent?.lobId || !agent.teamId) {
    finish("error", "Agent must belong to a LOB and team.");
  }

  const [y, m, d] = parsed.date.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  const shiftStart =
    parsed.shiftType === "WORK" && parsed.start
      ? zonedDateTimeToUtc(parsed.date, parsed.start)
      : null;
  const shiftEnd =
    parsed.shiftType === "WORK" && parsed.end ? zonedDateTimeToUtc(parsed.date, parsed.end) : null;
  const bucket = parsed.shiftType === "WORK" ? parsed.bucket : "NONE";

  const existing = parsed.assignmentId
    ? await prisma.shiftAssignment.findFirst({
        where: {
          id: parsed.assignmentId,
          userId: agent.id,
          voidedAt: null,
        },
      })
    : await prisma.shiftAssignment.findFirst({
        where: { userId: agent.id, date, voidedAt: null },
      });

  const assignment = await prisma.$transaction(async (tx) => {
    let row;
    if (existing) {
      row = await tx.shiftAssignment.update({
        where: { id: existing.id },
        data: {
          shiftType: parsed.shiftType,
          bucket,
          shiftStart,
          shiftEnd,
          source: "MANUAL",
          notes: parsed.note ?? `Updated by ${actor.employeeId}`,
        },
      });
      await tx.shiftAssignmentRevision.create({
        data: {
          assignmentId: row.id,
          actorId: actor.id,
          action: "MANUAL_UPDATE",
          before: {
            shiftType: existing.shiftType,
            bucket: existing.bucket,
            shiftStart: existing.shiftStart?.toISOString() ?? null,
            shiftEnd: existing.shiftEnd?.toISOString() ?? null,
          },
          after: {
            shiftType: row.shiftType,
            bucket: row.bucket,
            shiftStart: row.shiftStart?.toISOString() ?? null,
            shiftEnd: row.shiftEnd?.toISOString() ?? null,
          },
        },
      });
    } else {
      row = await tx.shiftAssignment.create({
        data: {
          userId: agent.id,
          siteId: agent.siteId,
          lobId: agent.lobId!,
          teamId: agent.teamId!,
          date,
          shiftType: parsed.shiftType,
          bucket,
          shiftStart,
          shiftEnd,
          source: "MANUAL",
          notes: parsed.note ?? `Created by ${actor.employeeId}`,
        },
      });
      await tx.shiftAssignmentRevision.create({
        data: {
          assignmentId: row.id,
          actorId: actor.id,
          action: "MANUAL_CREATE",
          after: {
            shiftType: row.shiftType,
            bucket: row.bucket,
            shiftStart: row.shiftStart?.toISOString() ?? null,
            shiftEnd: row.shiftEnd?.toISOString() ?? null,
          },
        },
      });
    }

    await writeAudit(tx, {
      actorId: actor.id,
      actorRole: actor.role,
      action: existing ? "SHIFT_MANUAL_UPDATED" : "SHIFT_MANUAL_CREATED",
      entityType: "ShiftAssignment",
      entityId: row.id,
      siteId: agent.siteId,
      lobId: agent.lobId,
      reason: parsed.note ?? null,
    });
    return row;
  });

  await recomputeOuForLobDate({
    siteId: agent.siteId,
    lobId: agent.lobId!,
    date,
    actorId: actor.id,
    actorRole: actor.role,
    reason: `Manual schedule edit ${assignment.id}`,
  });

  const notified = await notifyAgentAndLead({
    agentId: agent.id,
    teamId: agent.teamId,
    supervisorId: agent.supervisorId,
    subject: "Your schedule was updated",
    body: `${calendarDateKey(date)} is now ${parsed.shiftType}${
      parsed.start && parsed.end ? ` ${parsed.start}–${parsed.end}` : ""
    }.`,
    entityId: assignment.id,
  });

  revalidatePath("/console/edit-schedule");
  revalidatePath("/console/team-schedules");
  revalidatePath("/console/staffing");
  revalidatePath("/schedule");
  revalidatePath("/notifications");
  finish(
    "ok",
    `Saved ${agent.name} (${agent.employeeId}) for ${parsed.date}. Notified ${notified} people. Over/under refreshed.`,
    `&userId=${agent.id}&date=${parsed.date}`,
  );
}
