"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { requirePermission } from "@/lib/auth/guard";
import { hashPassword } from "@/lib/auth/password";
import { writeAudit } from "@/lib/audit";
import { ROLES } from "@/lib/auth/permissions";
import { dateFromKey } from "@/lib/date";

export async function createUserAction(formData: FormData) {
  const actor = await requirePermission("user:manage");
  const parsed = z
    .object({
      employeeId: z.string().min(1).max(40),
      name: z.string().min(1).max(120),
      email: z.string().email(),
      role: z.enum(ROLES),
      lobId: z.string().optional(),
      teamId: z.string().optional(),
      password: z.string().min(12).max(200),
      isTeamLead: z.coerce.boolean().optional(),
    })
    .parse({
      employeeId: formData.get("employeeId"),
      name: formData.get("name"),
      email: String(formData.get("email") ?? "").toLowerCase().trim(),
      role: formData.get("role"),
      lobId: formData.get("lobId") || undefined,
      teamId: formData.get("teamId") || undefined,
      password: formData.get("password"),
      isTeamLead: formData.get("isTeamLead") === "on",
    });

  const user = await prisma.$transaction(async (tx) => {
    const created = await tx.user.create({
      data: {
        employeeId: parsed.employeeId,
        name: parsed.name,
        email: parsed.email,
        personalEmail: `${parsed.email.split("@")[0]}.personal@example.com`,
        role: parsed.role,
        siteId: actor.siteId,
        lobId: parsed.lobId || null,
        teamId: parsed.teamId || null,
        isTeamLead: parsed.isTeamLead ?? false,
        status: "ACTIVE",
      },
    });
    await tx.credential.create({
      data: { userId: created.id, passwordHash: await hashPassword(parsed.password) },
    });
    if (
      parsed.role === "SCHEDULER" ||
      parsed.role === "WFM_LEADER" ||
      parsed.role === "OPS_LEADER" ||
      parsed.role === "OPS_MANAGER" ||
      parsed.role === "OPS_TEAM_LEAD" ||
      parsed.role === "DIRECTOR"
    ) {
      await tx.userScope.create({
        data: {
          userId: created.id,
          siteId: actor.siteId,
          lobId: parsed.lobId || null,
          teamId: null,
          lobKey: parsed.lobId || "",
          teamKey: "",
        },
      });
    }
    await writeAudit(tx, {
      actorId: actor.id,
      actorRole: actor.role,
      action: "USER_CREATED",
      entityType: "User",
      entityId: created.id,
      siteId: actor.siteId,
      after: { email: created.email, role: created.role },
    });
    return created;
  });

  revalidatePath("/admin/users");
  void user;
}

export async function setUserStatusAction(formData: FormData) {
  const actor = await requirePermission("user:manage");
  const parsed = z
    .object({
      userId: z.string().min(1),
      status: z.enum(["ACTIVE", "INACTIVE", "SUSPENDED"]),
    })
    .parse({
      userId: formData.get("userId"),
      status: formData.get("status"),
    });

  const before = await prisma.user.findUniqueOrThrow({ where: { id: parsed.userId } });
  await prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id: parsed.userId }, data: { status: parsed.status } });
    await writeAudit(tx, {
      actorId: actor.id,
      actorRole: actor.role,
      action: "USER_STATUS_CHANGED",
      entityType: "User",
      entityId: parsed.userId,
      siteId: actor.siteId,
      before: { status: before.status },
      after: { status: parsed.status },
    });
  });
  revalidatePath("/admin/users");
}

export async function createOrgUnitAction(formData: FormData) {
  const actor = await requirePermission("org:manage");
  const kind = String(formData.get("kind"));
  if (kind === "lob") {
    const data = z
      .object({ code: z.string().min(1).max(20), name: z.string().min(1).max(80) })
      .parse({ code: formData.get("code"), name: formData.get("name") });
    const lob = await prisma.lob.create({
      data: { siteId: actor.siteId, code: data.code.toUpperCase(), name: data.name },
    });
    await writeAudit(prisma, {
      actorId: actor.id,
      actorRole: actor.role,
      action: "LOB_CREATED",
      entityType: "Lob",
      entityId: lob.id,
      siteId: actor.siteId,
      after: data,
    });
  } else if (kind === "team") {
    const data = z
      .object({
        lobId: z.string().min(1),
        code: z.string().min(1).max(20),
        name: z.string().min(1).max(80),
      })
      .parse({
        lobId: formData.get("lobId"),
        code: formData.get("code"),
        name: formData.get("name"),
      });
    const team = await prisma.team.create({
      data: {
        siteId: actor.siteId,
        lobId: data.lobId,
        code: data.code.toUpperCase(),
        name: data.name,
      },
    });
    await writeAudit(prisma, {
      actorId: actor.id,
      actorRole: actor.role,
      action: "TEAM_CREATED",
      entityType: "Team",
      entityId: team.id,
      siteId: actor.siteId,
      lobId: data.lobId,
      after: data,
    });
  }
  revalidatePath("/admin/org");
}

export async function upsertBucketRuleAction(formData: FormData) {
  const actor = await requirePermission("bucket-rule:manage");
  const data = z
    .object({
      bucket: z.enum(["OPENER", "MID", "CLOSER"]),
      shiftStartFromMinute: z.coerce.number().int().min(0).max(1439),
      shiftStartToMinute: z.coerce.number().int().min(1).max(1440),
      coverageStartMinute: z.coerce.number().int().min(0).max(1439),
      coverageEndMinute: z.coerce.number().int().min(1).max(1440),
      lobId: z.string().optional(),
    })
    .parse({
      bucket: formData.get("bucket"),
      shiftStartFromMinute: formData.get("shiftStartFromMinute"),
      shiftStartToMinute: formData.get("shiftStartToMinute"),
      coverageStartMinute: formData.get("coverageStartMinute"),
      coverageEndMinute: formData.get("coverageEndMinute"),
      lobId: formData.get("lobId") || undefined,
    });

  await prisma.$transaction(async (tx) => {
    await tx.bucketRule.updateMany({
      where: {
        siteId: actor.siteId,
        scopeKey: data.lobId ?? "",
        bucket: data.bucket,
        active: true,
      },
      data: { active: false },
    });
    const rule = await tx.bucketRule.create({
      data: {
        siteId: actor.siteId,
        lobId: data.lobId ?? null,
        scopeKey: data.lobId ?? "",
        bucket: data.bucket,
        shiftStartFromMinute: data.shiftStartFromMinute,
        shiftStartToMinute: data.shiftStartToMinute,
        coverageStartMinute: data.coverageStartMinute,
        coverageEndMinute: data.coverageEndMinute,
        active: true,
      },
    });
    await writeAudit(tx, {
      actorId: actor.id,
      actorRole: actor.role,
      action: "BUCKET_RULE_UPSERTED",
      entityType: "BucketRule",
      entityId: rule.id,
      siteId: actor.siteId,
      lobId: data.lobId ?? null,
      after: data,
    });
  });
  revalidatePath("/admin/bucket-rules");
  revalidatePath("/console/bucket-rules");
}

export async function createLeaveTypeAction(formData: FormData) {
  const actor = await requirePermission("policy:manage");
  const data = z
    .object({
      code: z.string().min(1).max(20),
      name: z.string().min(1).max(80),
      requiresAllocation: z.coerce.boolean().optional(),
      color: z.string().optional(),
    })
    .parse({
      code: formData.get("code"),
      name: formData.get("name"),
      requiresAllocation: formData.get("requiresAllocation") === "on",
      color: formData.get("color") || undefined,
    });
  const leaveType = await prisma.leaveType.create({
    data: {
      siteId: actor.siteId,
      code: data.code.toUpperCase(),
      name: data.name,
      requiresAllocation: data.requiresAllocation ?? false,
      color: data.color,
    },
  });
  await writeAudit(prisma, {
    actorId: actor.id,
    actorRole: actor.role,
    action: "LEAVE_TYPE_CREATED",
    entityType: "LeaveType",
    entityId: leaveType.id,
    siteId: actor.siteId,
    after: data,
  });
  revalidatePath("/admin/leave-types");
}

export async function createBlackoutAction(formData: FormData) {
  const actor = await requirePermission("blackout:manage");
  const data = z
    .object({
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      reason: z.string().min(1).max(200),
      lobId: z.string().optional(),
    })
    .parse({
      date: formData.get("date"),
      reason: formData.get("reason"),
      lobId: formData.get("lobId") || undefined,
    });
  const row = await prisma.blackoutDate.create({
    data: {
      siteId: actor.siteId,
      lobId: data.lobId ?? null,
      scopeKey: data.lobId ?? "",
      date: dateFromKey(data.date),
      reason: data.reason,
      createdById: actor.id,
    },
  });
  await writeAudit(prisma, {
    actorId: actor.id,
    actorRole: actor.role,
    action: "BLACKOUT_CREATED",
    entityType: "BlackoutDate",
    entityId: row.id,
    siteId: actor.siteId,
    lobId: data.lobId ?? null,
    after: data,
  });
  revalidatePath("/admin/blackouts");
  revalidatePath("/console/blackouts");
}

export async function createHolidayAction(formData: FormData) {
  const actor = await requirePermission("holiday:manage");
  const data = z
    .object({
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      name: z.string().min(1).max(120),
      lobId: z.string().optional(),
    })
    .parse({
      date: formData.get("date"),
      name: formData.get("name"),
      lobId: formData.get("lobId") || undefined,
    });
  const row = await prisma.holiday.create({
    data: {
      siteId: actor.siteId,
      lobId: data.lobId ?? null,
      scopeKey: data.lobId ?? "",
      date: dateFromKey(data.date),
      name: data.name,
      createdById: actor.id,
    },
  });
  await writeAudit(prisma, {
    actorId: actor.id,
    actorRole: actor.role,
    action: "HOLIDAY_CREATED",
    entityType: "Holiday",
    entityId: row.id,
    siteId: actor.siteId,
    after: data,
  });
  revalidatePath("/admin/holidays");
  revalidatePath("/console/holidays");
}

export async function softDeleteBlackoutAction(formData: FormData) {
  const actor = await requirePermission("blackout:manage");
  const id = String(formData.get("id") ?? "");
  const existing = await prisma.blackoutDate.findFirst({
    where: { id, siteId: actor.siteId, deletedAt: null },
  });
  if (!existing) throw new Error("Blackout not found in your site.");
  await prisma.blackoutDate.update({ where: { id: existing.id }, data: { deletedAt: new Date() } });
  await writeAudit(prisma, {
    actorId: actor.id,
    actorRole: actor.role,
    action: "BLACKOUT_DELETED",
    entityType: "BlackoutDate",
    entityId: existing.id,
    siteId: actor.siteId,
  });
  revalidatePath("/admin/blackouts");
  revalidatePath("/console/blackouts");
}

export async function softDeleteHolidayAction(formData: FormData) {
  const actor = await requirePermission("holiday:manage");
  const id = String(formData.get("id") ?? "");
  const existing = await prisma.holiday.findFirst({
    where: { id, siteId: actor.siteId, deletedAt: null },
  });
  if (!existing) throw new Error("Holiday not found in your site.");
  await prisma.holiday.update({ where: { id: existing.id }, data: { deletedAt: new Date() } });
  await writeAudit(prisma, {
    actorId: actor.id,
    actorRole: actor.role,
    action: "HOLIDAY_DELETED",
    entityType: "Holiday",
    entityId: existing.id,
    siteId: actor.siteId,
  });
  revalidatePath("/admin/holidays");
  revalidatePath("/console/holidays");
}

export async function toggleEmailTemplateAction(formData: FormData) {
  const actor = await requirePermission("template:manage");
  const id = String(formData.get("id") ?? "");
  const enabled = String(formData.get("enabled") ?? "") === "1";
  const row = await prisma.emailTemplate.update({
    where: { id },
    data: { enabled, updatedById: actor.id },
  });
  await writeAudit(prisma, {
    actorId: actor.id,
    actorRole: actor.role,
    action: enabled ? "EMAIL_TEMPLATE_ENABLED" : "EMAIL_TEMPLATE_DISABLED",
    entityType: "EmailTemplate",
    entityId: row.id,
    siteId: actor.siteId,
    after: { key: row.key, enabled },
  });
  revalidatePath("/admin/templates");
}
