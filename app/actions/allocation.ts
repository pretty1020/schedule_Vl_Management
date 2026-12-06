"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { requirePermission } from "@/lib/auth/guard";
import { writeAudit } from "@/lib/audit";
import { recomputeDailyAllocation } from "@/lib/allocation";
import { assertScope, grantsFor } from "@/lib/scope";

export async function setTotalSlotsAction(formData: FormData) {
  const actor = await requirePermission("allocation:plan");
  const parsed = z
    .object({
      allocationId: z.string().min(1),
      totalSlots: z.coerce.number().int().min(0).max(500),
    })
    .parse({
      allocationId: formData.get("allocationId"),
      totalSlots: formData.get("totalSlots"),
    });

  const allocation = await prisma.dailyVLAllocation.findUniqueOrThrow({
    where: { id: parsed.allocationId },
  });
  const { grants, unrestricted } = await grantsFor(actor.id, actor.role);
  if (!assertScope(grants, unrestricted, { siteId: allocation.siteId, lobId: allocation.lobId })) {
    throw new Error("Out of scope.");
  }

  if (allocation.mode === "AUTO" && !allocation.lockedAt) {
    await recomputeDailyAllocation({
      prisma,
      siteId: allocation.siteId,
      lobId: allocation.lobId,
      leaveTypeId: allocation.leaveTypeId,
      date: allocation.date,
      totalSlots: parsed.totalSlots,
      actorId: actor.id,
      actorRole: actor.role,
    });
  } else {
    await prisma.dailyVLAllocation.update({
      where: { id: allocation.id },
      data: { totalSlots: parsed.totalSlots },
    });
  }
  revalidatePath("/console/planner");
}

export async function overrideAllocationAction(formData: FormData) {
  const actor = await requirePermission("allocation:override");
  const parsed = z
    .object({
      allocationId: z.string().min(1),
      openerSlots: z.coerce.number().int().min(0),
      midSlots: z.coerce.number().int().min(0),
      closerSlots: z.coerce.number().int().min(0),
      reason: z.string().min(3).max(500),
    })
    .parse({
      allocationId: formData.get("allocationId"),
      openerSlots: formData.get("openerSlots"),
      midSlots: formData.get("midSlots"),
      closerSlots: formData.get("closerSlots"),
      reason: formData.get("reason"),
    });

  const allocation = await prisma.dailyVLAllocation.findUniqueOrThrow({
    where: { id: parsed.allocationId },
  });
  const { grants, unrestricted } = await grantsFor(actor.id, actor.role);
  if (!assertScope(grants, unrestricted, { siteId: allocation.siteId, lobId: allocation.lobId })) {
    throw new Error("Out of scope.");
  }

  const slotSum = parsed.openerSlots + parsed.midSlots + parsed.closerSlots;
  await prisma.$transaction(async (tx) => {
    await tx.dailyVLAllocation.update({
      where: { id: allocation.id },
      data: {
        openerSlots: parsed.openerSlots,
        midSlots: parsed.midSlots,
        closerSlots: parsed.closerSlots,
        shortfall: Math.max(0, allocation.totalSlots - slotSum),
        overAllocatedBy: Math.max(0, slotSum - allocation.totalSlots),
        mode: "OVERRIDDEN",
        overriddenById: actor.id,
        overrideReason: parsed.reason,
        overriddenAt: new Date(),
        version: { increment: 1 },
      },
    });
    await writeAudit(tx, {
      actorId: actor.id,
      actorRole: actor.role,
      action: "ALLOCATION_OVERRIDDEN",
      entityType: "DailyVLAllocation",
      entityId: allocation.id,
      siteId: allocation.siteId,
      lobId: allocation.lobId,
      reason: parsed.reason,
      before: {
        openerSlots: allocation.openerSlots,
        midSlots: allocation.midSlots,
        closerSlots: allocation.closerSlots,
      },
      after: {
        openerSlots: parsed.openerSlots,
        midSlots: parsed.midSlots,
        closerSlots: parsed.closerSlots,
      },
    });
  });
  revalidatePath("/console/planner");
}

export async function lockAllocationAction(formData: FormData) {
  const actor = await requirePermission("allocation:lock");
  const allocationId = String(formData.get("allocationId") ?? "");
  const lock = String(formData.get("lock") ?? "1") === "1";
  const allocation = await prisma.dailyVLAllocation.findUniqueOrThrow({ where: { id: allocationId } });
  await prisma.dailyVLAllocation.update({
    where: { id: allocationId },
    data: lock
      ? { lockedAt: new Date(), lockedById: actor.id }
      : { lockedAt: null, lockedById: null },
  });
  await writeAudit(prisma, {
    actorId: actor.id,
    actorRole: actor.role,
    action: lock ? "ALLOCATION_LOCKED" : "ALLOCATION_UNLOCKED",
    entityType: "DailyVLAllocation",
    entityId: allocation.id,
    siteId: allocation.siteId,
    lobId: allocation.lobId,
  });
  revalidatePath("/console/planner");
}

export async function resetAllocationAutoAction(formData: FormData) {
  const actor = await requirePermission("allocation:plan");
  const allocationId = String(formData.get("allocationId") ?? "");
  const allocation = await prisma.dailyVLAllocation.findUniqueOrThrow({ where: { id: allocationId } });
  await prisma.dailyVLAllocation.update({
    where: { id: allocationId },
    data: {
      mode: "AUTO",
      overrideReason: null,
      overriddenAt: null,
      overriddenById: null,
      lockedAt: null,
      lockedById: null,
    },
  });
  await recomputeDailyAllocation({
    prisma,
    siteId: allocation.siteId,
    lobId: allocation.lobId,
    leaveTypeId: allocation.leaveTypeId,
    date: allocation.date,
    totalSlots: allocation.totalSlots,
    actorId: actor.id,
    actorRole: actor.role,
    reason: "Reset to Auto",
  });
  revalidatePath("/console/planner");
}

export async function ensurePlannerDate(dateKey?: string) {
  return dateKey && /^\d{4}-\d{2}-\d{2}$/.test(dateKey) ? dateKey : "2026-12-10";
}
