import { formatInTimeZone } from "date-fns-tz";
import type { Prisma, PrismaClient, ShiftBucket } from "@/generated/prisma/client";
import { BUCKETS, type Bucket } from "@/lib/allocation/types";
import { calendarDate } from "@/lib/time/timezone";

export type UploadDb = PrismaClient | Prisma.TransactionClient;

export const MAX_UPLOAD_ROWS = 20_000;
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

/** A bucket rule as stored (site-wide when lobId is null). */
export type BucketRuleInput = {
  lobId: string | null;
  bucket: ShiftBucket;
  shiftStartFromMinute: number;
  shiftStartToMinute: number;
  coverageStartMinute: number;
  coverageEndMinute: number;
};

export type ResolvedBucketRule = Omit<BucketRuleInput, "bucket"> & { bucket: Bucket };

export async function loadBucketRules(db: UploadDb, siteId: string): Promise<BucketRuleInput[]> {
  const rules = await db.bucketRule.findMany({
    where: { siteId, active: true, bucket: { not: "NONE" } },
    select: {
      lobId: true,
      bucket: true,
      shiftStartFromMinute: true,
      shiftStartToMinute: true,
      coverageStartMinute: true,
      coverageEndMinute: true,
    },
  });
  return rules;
}

/** One rule per bucket for the LOB: a LOB-specific rule wins over the site-wide rule. */
export function rulesForLob(rules: readonly BucketRuleInput[], lobId: string | null): ResolvedBucketRule[] {
  const resolved: ResolvedBucketRule[] = [];
  for (const bucket of BUCKETS) {
    const rule =
      (lobId ? rules.find((r) => r.bucket === bucket && r.lobId === lobId) : undefined) ??
      rules.find((r) => r.bucket === bucket && r.lobId === null);
    if (rule) resolved.push({ ...rule, bucket });
  }
  return resolved;
}

/** Minutes since local midnight for an instant in the given IANA timezone. */
export function minutesInZone(instant: Date, timeZone: string): number {
  const [hours, minutes] = formatInTimeZone(instant, timeZone, "HH:mm").split(":").map(Number);
  return hours * 60 + minutes;
}

function inWindow(minute: number, from: number, to: number): boolean {
  // from > to means the window wraps past midnight.
  return from <= to ? minute >= from && minute < to : minute >= from || minute < to;
}

/** Classifies a shift start (minutes since local midnight) using the shift-start windows. */
export function classifyShiftStart(startMinute: number, rules: readonly ResolvedBucketRule[]): ShiftBucket {
  for (const rule of rules) {
    if (inWindow(startMinute, rule.shiftStartFromMinute, rule.shiftStartToMinute)) return rule.bucket;
  }
  return "NONE";
}

function segments(start: number, end: number): Array<[number, number]> {
  return start <= end
    ? [[start, end]]
    : [
        [start, 1440],
        [0, end],
      ];
}

function overlap(aStart: number, aEnd: number, bStart: number, bEnd: number): number {
  let total = 0;
  for (const [s1, e1] of segments(aStart, aEnd)) {
    for (const [s2, e2] of segments(bStart, bEnd)) {
      total += Math.max(0, Math.min(e1, e2) - Math.max(s1, s2));
    }
  }
  return total;
}

/**
 * Derives the bucket for an interval from coverage windows: the bucket whose coverage window
 * overlaps the interval the most. Ties resolve in OPENER, MID, CLOSER order. No overlap is NONE.
 */
export function deriveIntervalBucket(
  intervalStart: number,
  intervalEnd: number,
  rules: readonly ResolvedBucketRule[],
): ShiftBucket {
  let best: ShiftBucket = "NONE";
  let bestOverlap = 0;
  for (const rule of rules) {
    const amount = overlap(intervalStart, intervalEnd, rule.coverageStartMinute, rule.coverageEndMinute);
    if (amount > bestOverlap) {
      best = rule.bucket;
      bestOverlap = amount;
    }
  }
  return best;
}

/** Parses a strict YYYY-MM-DD calendar date to a UTC-midnight Date, or null when invalid. */
export function parseDateKey(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = calendarDate(year, month, day);
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
    ? date
    : null;
}

export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function chunk<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}
