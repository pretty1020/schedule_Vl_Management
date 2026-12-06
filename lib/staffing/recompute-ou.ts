import { randomUUID } from "node:crypto";
import type { Prisma, PrismaClient, Role, ShiftBucket, ShiftType } from "@/generated/prisma/client";
import { recomputeDailyAllocation } from "@/lib/allocation/persist";
import { writeAudit } from "@/lib/audit";
import { prisma } from "@/lib/db/prisma";
import { calendarDateKey, DEFAULT_TIMEZONE, formatInSiteZone } from "@/lib/time/timezone";
import { loadBucketRules, deriveIntervalBucket, rulesForLob } from "@/lib/uploads/shared";

type Db = PrismaClient | Prisma.TransactionClient;

export type ShiftLike = {
  id: string;
  shiftType: ShiftType;
  bucket: ShiftBucket;
  shiftStart: Date | null;
  shiftEnd: Date | null;
};

function minuteOfDay(instant: Date, timeZone = DEFAULT_TIMEZONE): number {
  const hm = formatInSiteZone(instant, timeZone, "HH:mm");
  const [hours, minutes] = hm.split(":").map(Number);
  return hours * 60 + minutes;
}

function overlapsInterval(
  shift: ShiftLike,
  intervalStart: number,
  intervalEnd: number,
  timeZone = DEFAULT_TIMEZONE,
): boolean {
  if (shift.shiftType !== "WORK" || !shift.shiftStart || !shift.shiftEnd) return false;
  let start = minuteOfDay(shift.shiftStart, timeZone);
  let end = minuteOfDay(shift.shiftEnd, timeZone);
  if (end <= start) end += 1440; // overnight
  const intervals: Array<[number, number]> = [[start, end]];
  if (end > 1440) intervals.push([0, end - 1440]);
  return intervals.some(([s, e]) => s < intervalEnd && e > intervalStart);
}

async function loadRequiredByInterval(
  db: Db,
  input: { siteId: string; lobId: string; date: Date },
): Promise<Map<number, { required: number; bucket: ShiftBucket }>> {
  const activation = await db.staffingActivation.findFirst({
    where: { lobId: input.lobId, date: input.date, active: true },
    select: { batchId: true },
  });
  const batchId =
    activation?.batchId ??
    (
      await db.overUnderEntry.findFirst({
        where: { siteId: input.siteId, lobId: input.lobId, date: input.date },
        orderBy: { createdAt: "desc" },
        select: { batchId: true },
      })
    )?.batchId;

  const map = new Map<number, { required: number; bucket: ShiftBucket }>();
  if (!batchId) return map;
  const rows = await db.overUnderEntry.findMany({
    where: { batchId, lobId: input.lobId, date: input.date },
    select: { intervalStartMinute: true, required: true, derivedBucket: true },
  });
  for (const row of rows) {
    map.set(row.intervalStartMinute, {
      required: Number(row.required),
      bucket: row.derivedBucket,
    });
  }
  return map;
}

export async function loadWorkShiftsForLobDate(
  db: Db,
  input: { siteId: string; lobId: string; date: Date },
): Promise<ShiftLike[]> {
  return db.shiftAssignment.findMany({
    where: {
      siteId: input.siteId,
      lobId: input.lobId,
      date: input.date,
      voidedAt: null,
    },
    select: {
      id: true,
      shiftType: true,
      bucket: true,
      shiftStart: true,
      shiftEnd: true,
    },
  });
}

/** Count scheduled headcount per 30-minute interval from WORK shifts. */
export function scheduledByInterval(
  shifts: readonly ShiftLike[],
  timeZone = DEFAULT_TIMEZONE,
): Map<number, number> {
  const counts = new Map<number, number>();
  for (let minute = 0; minute < 1440; minute += 30) {
    let count = 0;
    for (const shift of shifts) {
      if (overlapsInterval(shift, minute, minute + 30, timeZone)) count += 1;
    }
    counts.set(minute, count);
  }
  return counts;
}

export function applyShiftOverride(
  shifts: readonly ShiftLike[],
  assignmentId: string,
  override: Partial<ShiftLike> | null,
): ShiftLike[] {
  return shifts
    .map((shift) => {
      if (shift.id !== assignmentId) return shift;
      if (!override) return null;
      return { ...shift, ...override };
    })
    .filter((row): row is ShiftLike => row !== null);
}

export type IntervalProjection = {
  intervalStartMinute: number;
  intervalEndMinute: number;
  required: number;
  scheduled: number;
  variance: number;
  derivedBucket: ShiftBucket;
};

export async function projectOuIntervals(input: {
  siteId: string;
  lobId: string;
  date: Date;
  shifts: readonly ShiftLike[];
  client?: Db;
}): Promise<IntervalProjection[]> {
  const db = input.client ?? prisma;
  const requiredMap = await loadRequiredByInterval(db, input);
  const scheduledMap = scheduledByInterval(input.shifts);
  const bucketRules = await loadBucketRules(db, input.siteId);
  const rules = rulesForLob(bucketRules, input.lobId);

  const minutes = new Set<number>([...requiredMap.keys(), ...scheduledMap.keys()]);
  if (minutes.size === 0) {
    for (let minute = 0; minute < 1440; minute += 30) minutes.add(minute);
  }

  return [...minutes]
    .sort((a, b) => a - b)
    .map((start) => {
      const end = start + 30;
      const required = requiredMap.get(start)?.required ?? 0;
      const scheduled = scheduledMap.get(start) ?? 0;
      const derivedBucket =
        requiredMap.get(start)?.bucket ?? deriveIntervalBucket(start, end, rules);
      return {
        intervalStartMinute: start,
        intervalEndMinute: end,
        required,
        scheduled,
        variance: scheduled - required,
        derivedBucket,
      };
    });
}

/**
 * Rebuild active OU for one LOB/date from current WORK shifts (keeps prior required).
 * Used after schedule-change or leave approval so ops/scheduler weekly OU stays current.
 */
export async function recomputeOuForLobDate(input: {
  siteId: string;
  lobId: string;
  date: Date;
  actorId: string;
  actorRole: Role;
  reason: string;
  client?: PrismaClient;
}): Promise<{ batchId: string; intervals: number } | null> {
  const db = input.client ?? prisma;
  const shifts = await loadWorkShiftsForLobDate(db, input);
  const intervals = await projectOuIntervals({
    siteId: input.siteId,
    lobId: input.lobId,
    date: input.date,
    shifts,
    client: db,
  });
  if (intervals.length === 0) return null;

  const dateKey = calendarDateKey(input.date);
  const now = new Date();

  return db.$transaction(async (tx) => {
    const batch = await tx.uploadBatch.create({
      data: {
        kind: "OVER_UNDER",
        status: "COMMITTED",
        siteId: input.siteId,
        lobId: input.lobId,
        fileName: `auto-ou-${dateKey}-${randomUUID().slice(0, 8)}.csv`,
        contentType: "text/csv",
        byteSize: 0,
        checksumSha256: `auto-${input.lobId}-${dateKey}-${now.getTime()}`,
        uploadedById: input.actorId,
        rowCount: intervals.length,
        errorCount: 0,
        committedAt: now,
      },
    });

    await tx.overUnderEntry.createMany({
      data: intervals.map((row) => ({
        batchId: batch.id,
        siteId: input.siteId,
        lobId: input.lobId,
        date: input.date,
        intervalStartMinute: row.intervalStartMinute,
        intervalEndMinute: row.intervalEndMinute,
        required: row.required,
        scheduled: row.scheduled,
        variance: row.variance,
        derivedBucket: row.derivedBucket,
      })),
    });

    await tx.staffingActivation.updateMany({
      where: { lobId: input.lobId, date: input.date, active: true },
      data: { active: false, deactivatedAt: now },
    });
    await tx.staffingActivation.create({
      data: {
        siteId: input.siteId,
        lobId: input.lobId,
        date: input.date,
        batchId: batch.id,
        active: true,
        activatedAt: now,
      },
    });

    const allocations = await tx.dailyVLAllocation.findMany({
      where: { lobId: input.lobId, date: input.date },
      select: { leaveTypeId: true },
    });
    for (const { leaveTypeId } of allocations) {
      await recomputeDailyAllocation({
        prisma: tx,
        siteId: input.siteId,
        lobId: input.lobId,
        leaveTypeId,
        date: input.date,
        actorId: input.actorId,
        actorRole: input.actorRole,
        reason: input.reason,
      });
    }

    await writeAudit(tx, {
      actorId: input.actorId,
      actorRole: input.actorRole,
      action: "OU_RECOMPUTED",
      entityType: "UploadBatch",
      entityId: batch.id,
      siteId: input.siteId,
      lobId: input.lobId,
      reason: input.reason,
      after: { date: dateKey, intervals: intervals.length },
    });

    return { batchId: batch.id, intervals: intervals.length };
  });
}
