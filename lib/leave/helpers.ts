import { remainingForBucket } from "@/lib/balance";
import { calendarDateKey, formatInSiteZone, zonedDateTimeToUtc } from "@/lib/time/timezone";
import { LeaveError } from "./errors";

export type LeaveBucket = "OPENER" | "MID" | "CLOSER";

export type DateStatus = "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED" | "WAITLISTED" | "EXPIRED";

const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;

export function dateKeyToDate(key: string): Date {
  return new Date(`${key}T00:00:00.000Z`);
}

export function isValidDateKey(key: string): boolean {
  if (!DATE_KEY_RE.test(key)) return false;
  const parsed = dateKeyToDate(key);
  return !Number.isNaN(parsed.getTime()) && calendarDateKey(parsed) === key;
}

/** Validates, de-duplicates and sorts yyyy-MM-dd keys. */
export function normalizeDateKeys(keys: readonly string[]): string[] {
  if (keys.length === 0) throw new LeaveError("INVALID_INPUT", "Select at least one date.");
  const bad = keys.filter((key) => !isValidDateKey(key));
  if (bad.length > 0) {
    throw new LeaveError("INVALID_INPUT", `Invalid date key(s): ${bad.join(", ")}. Use yyyy-MM-dd.`);
  }
  return [...new Set(keys)].sort();
}

/** Whole calendar days from `fromKey` to `toKey` (negative when `toKey` is earlier). */
export function dayDiff(fromKey: string, toKey: string): number {
  return Math.round((dateKeyToDate(toKey).getTime() - dateKeyToDate(fromKey).getTime()) / DAY_MS);
}

export function siteTodayKey(now: Date, timeZone: string): string {
  return formatInSiteZone(now, timeZone, "yyyy-MM-dd");
}

/** Instant at which the given site-local calendar date begins. */
export function siteDateStart(dateKey: string, timeZone: string): Date {
  return zonedDateTimeToUtc(dateKey, "00:00", timeZone);
}

export function hasDateStarted(dateKey: string, timeZone: string, now: Date): boolean {
  return now.getTime() >= siteDateStart(dateKey, timeZone).getTime();
}

export function meetsNotice(todayKey: string, dateKey: string, minNoticeDays: number): boolean {
  return dayDiff(todayKey, dateKey) >= Math.max(0, minNoticeDays);
}

export function remainingSlots(
  allocation: Parameters<typeof remainingForBucket>[0],
  bucket: LeaveBucket,
): number {
  return remainingForBucket(allocation, bucket);
}

export type DateOutcome = "PENDING" | "APPROVED" | "WAITLISTED" | "UNAVAILABLE";

/** Decides what happens to one date given the slots left in its bucket. */
export function resolveDateOutcome(input: {
  remaining: number;
  waitlistEnabled: boolean;
  autoApprove: boolean;
}): DateOutcome {
  if (input.remaining > 0) return input.autoApprove ? "APPROVED" : "PENDING";
  return input.waitlistEnabled ? "WAITLISTED" : "UNAVAILABLE";
}

/** Request-level status derived from its per-date statuses. */
export function deriveRequestStatus(
  statuses: readonly DateStatus[],
): "PENDING" | "APPROVED" | "WAITLISTED" | "REJECTED" | "CANCELLED" | "EXPIRED" {
  if (statuses.length === 0) return "PENDING";
  if (statuses.includes("WAITLISTED")) return "WAITLISTED";
  if (statuses.every((s) => s === "APPROVED")) return "APPROVED";
  if (statuses.every((s) => s === "CANCELLED")) return "CANCELLED";
  if (statuses.every((s) => s === "REJECTED")) return "REJECTED";
  if (statuses.every((s) => s === "EXPIRED")) return "EXPIRED";
  return "PENDING";
}

export type WaitlistCandidate = {
  id: string;
  queuedAt: Date | null;
  createdAt: Date;
  hireDate: Date | null;
};

function nullsLast(a: Date | null, b: Date | null): number {
  if (a && b) return a.getTime() - b.getTime();
  if (a) return -1;
  if (b) return 1;
  return 0;
}

/** Seniority (earliest hire date, nulls last) when enabled, then queue time, then creation, then id. */
export function sortWaitlist<T extends WaitlistCandidate>(
  candidates: readonly T[],
  priorityBySeniority: boolean,
): T[] {
  return [...candidates].sort((a, b) => {
    if (priorityBySeniority) {
      const byHire = nullsLast(a.hireDate, b.hireDate);
      if (byHire !== 0) return byHire;
    }
    return (
      nullsLast(a.queuedAt, b.queuedAt) ||
      a.createdAt.getTime() - b.createdAt.getTime() ||
      a.id.localeCompare(b.id)
    );
  });
}
