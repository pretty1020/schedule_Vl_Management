import { Prisma } from "@/generated/prisma/client";
import type {
  BalanceLedgerReason,
  LeaveBalance,
  LeaveRequestStatus,
  Role,
  ShiftBucket,
} from "@/generated/prisma/client";
import { availableBalance, bucketCounter } from "@/lib/balance";
import { calendarDateKey } from "@/lib/time/timezone";
import { LeaveError } from "./errors";
import { deriveRequestStatus, type DateStatus, type LeaveBucket } from "./helpers";

export type Tx = Prisma.TransactionClient;

export const TX_OPTIONS = { maxWait: 10_000, timeout: 30_000 } as const;

export function isLeaveBucket(bucket: ShiftBucket): bucket is LeaveBucket {
  return bucket !== "NONE";
}

type LockTable = "daily_vl_allocations" | "leave_balances" | "leave_requests";

/** SELECT ... FOR UPDATE in id order. Lock order everywhere: allocations, then request, then balance. */
export async function lockRows(tx: Tx, table: LockTable, ids: readonly string[]): Promise<void> {
  const unique = [...new Set(ids)].sort();
  if (unique.length === 0) return;
  await tx.$queryRaw(
    Prisma.sql`SELECT id FROM ${Prisma.raw(`"${table}"`)} WHERE id IN (${Prisma.join(unique)}) ORDER BY id FOR UPDATE`,
  );
}

/** Locks (when present) and returns the user's balance row for the year. */
export async function lockBalance(
  tx: Tx,
  userId: string,
  leaveTypeId: string,
  year: number,
): Promise<LeaveBalance | null> {
  const found = await tx.leaveBalance.findUnique({
    where: { userId_leaveTypeId_year: { userId, leaveTypeId, year } },
    select: { id: true },
  });
  if (!found) return null;
  await lockRows(tx, "leave_balances", [found.id]);
  return tx.leaveBalance.findUnique({ where: { id: found.id } });
}

export async function adjustAllocation(
  tx: Tx,
  allocationId: string,
  bucket: ShiftBucket,
  change: { reserved?: number; used?: number },
): Promise<void> {
  if (!isLeaveBucket(bucket)) return;
  const data: Prisma.DailyVLAllocationUpdateInput = {};
  if (change.reserved) data[bucketCounter(bucket, "reserved")] = { increment: change.reserved };
  if (change.used) data[bucketCounter(bucket, "used")] = { increment: change.used };
  if (Object.keys(data).length === 0) return;
  await tx.dailyVLAllocation.update({ where: { id: allocationId }, data });
}

/** Moves days in the balance and writes one ledger row. Ledger delta is the change in available days. */
export async function adjustBalance(
  tx: Tx,
  args: {
    userId: string;
    leaveTypeId: string;
    year: number;
    pendingDelta?: number;
    usedDelta?: number;
    reason: BalanceLedgerReason;
    note?: string | null;
    actorId?: string | null;
    requestId?: string | null;
  },
): Promise<LeaveBalance> {
  const pendingDelta = args.pendingDelta ?? 0;
  const usedDelta = args.usedDelta ?? 0;
  const key = { userId: args.userId, leaveTypeId: args.leaveTypeId, year: args.year };
  const existing = await tx.leaveBalance.findUnique({ where: { userId_leaveTypeId_year: key } });
  if (!existing) {
    throw new LeaveError("BALANCE_NOT_FOUND", `No ${args.year} leave balance for this user.`);
  }
  const updated = await tx.leaveBalance.update({
    where: { id: existing.id },
    data: {
      ...(pendingDelta ? { pending: { increment: pendingDelta } } : {}),
      ...(usedDelta ? { used: { increment: usedDelta } } : {}),
    },
  });
  await tx.leaveBalanceLedger.create({
    data: {
      userId: args.userId,
      leaveTypeId: args.leaveTypeId,
      year: args.year,
      delta: -(pendingDelta + usedDelta),
      reason: args.reason,
      note: args.note ?? null,
      balanceAfter: availableBalance(updated),
      actorId: args.actorId ?? null,
      requestId: args.requestId ?? null,
    },
  });
  return updated;
}

/** Turns the day's WORK shift into LEAVE and records a revision. Other shift types are left alone. */
export async function markShiftLeave(
  tx: Tx,
  args: { userId: string; date: Date; bucket: ShiftBucket; actorId?: string | null; requestId: string },
): Promise<boolean> {
  const shift = await tx.shiftAssignment.findFirst({
    where: { userId: args.userId, date: args.date, voidedAt: null },
  });
  if (!shift || shift.shiftType !== "WORK") return false;
  await tx.shiftAssignment.update({ where: { id: shift.id }, data: { shiftType: "LEAVE" } });
  await tx.shiftAssignmentRevision.create({
    data: {
      assignmentId: shift.id,
      actorId: args.actorId ?? null,
      action: "LEAVE_APPROVED",
      before: { shiftType: "WORK", bucket: shift.bucket, requestId: args.requestId },
      after: { shiftType: "LEAVE", bucket: shift.bucket, requestId: args.requestId },
    },
  });
  return true;
}

/** Puts a LEAVE shift back to WORK (used when an approved leave is cancelled or rejected). */
export async function restoreShiftWork(
  tx: Tx,
  args: { userId: string; date: Date; actorId?: string | null; requestId: string },
): Promise<boolean> {
  const shift = await tx.shiftAssignment.findFirst({
    where: { userId: args.userId, date: args.date, voidedAt: null },
  });
  if (!shift || shift.shiftType !== "LEAVE") return false;
  await tx.shiftAssignment.update({ where: { id: shift.id }, data: { shiftType: "WORK" } });
  await tx.shiftAssignmentRevision.create({
    data: {
      assignmentId: shift.id,
      actorId: args.actorId ?? null,
      action: "LEAVE_CANCELLED",
      before: { shiftType: "LEAVE", bucket: shift.bucket, requestId: args.requestId },
      after: { shiftType: "WORK", bucket: shift.bucket, requestId: args.requestId },
    },
  });
  return true;
}

/** Recomputes the request status from its date rows. */
export async function syncRequestStatus(
  tx: Tx,
  requestId: string,
  patch: Prisma.LeaveRequestUncheckedUpdateInput = {},
): Promise<LeaveRequestStatus> {
  const dates = await tx.leaveRequestDate.findMany({ where: { requestId }, select: { status: true } });
  const status = deriveRequestStatus(dates.map((d) => d.status as DateStatus));
  await tx.leaveRequest.update({ where: { id: requestId }, data: { ...patch, status } });
  return status;
}

export type ReleasableDate = {
  id: string;
  date: Date;
  bucket: ShiftBucket;
  allocationId: string;
  status: LeaveRequestStatus;
};

export type ReleasedSlot = { allocationId: string; bucket: LeaveBucket };

/**
 * Releases everything a request holds (reserved slots, pending days, used slots/days, LEAVE shifts) and
 * marks its live dates with `finalStatus`. Caller must already hold the allocation, request and balance locks.
 * Returns the slots that were freed so the caller can promote the waitlist.
 */
export async function releaseRequestDates(
  tx: Tx,
  args: {
    request: { id: string; userId: string; leaveTypeId: string };
    dates: readonly ReleasableDate[];
    finalStatus: "CANCELLED" | "REJECTED";
    year: number;
    actorId: string | null;
    note: string | null;
    now: Date;
  },
): Promise<ReleasedSlot[]> {
  const freed: ReleasedSlot[] = [];
  let pendingCount = 0;
  let usedCount = 0;

  for (const row of args.dates) {
    if (row.status !== "PENDING" && row.status !== "APPROVED" && row.status !== "WAITLISTED") continue;
    if (row.status === "PENDING") {
      pendingCount += 1;
      await adjustAllocation(tx, row.allocationId, row.bucket, { reserved: -1 });
    } else if (row.status === "APPROVED") {
      usedCount += 1;
      await adjustAllocation(tx, row.allocationId, row.bucket, { used: -1 });
      if (isLeaveBucket(row.bucket)) {
        await restoreShiftWork(tx, {
          userId: args.request.userId,
          date: row.date,
          actorId: args.actorId,
          requestId: args.request.id,
        });
      }
    }
    if (row.status !== "WAITLISTED" && isLeaveBucket(row.bucket)) {
      freed.push({ allocationId: row.allocationId, bucket: row.bucket });
    }
    await tx.leaveRequestDate.update({
      where: { id: row.id },
      data: { status: args.finalStatus, releasedAt: args.now, waitlistPosition: null },
    });
  }

  if (pendingCount > 0) {
    await adjustBalance(tx, {
      userId: args.request.userId,
      leaveTypeId: args.request.leaveTypeId,
      year: args.year,
      pendingDelta: -pendingCount,
      reason: "RELEASE",
      note: args.note,
      actorId: args.actorId,
      requestId: args.request.id,
    });
  }
  if (usedCount > 0) {
    await adjustBalance(tx, {
      userId: args.request.userId,
      leaveTypeId: args.request.leaveTypeId,
      year: args.year,
      usedDelta: -usedCount,
      reason: args.finalStatus === "CANCELLED" ? "CANCELLATION" : "RELEASE",
      note: args.note,
      actorId: args.actorId,
      requestId: args.request.id,
    });
  }
  return freed;
}

export function dateKeyOf(date: Date): string {
  return calendarDateKey(date);
}

export type AuditActor = { id: string; role: Role };
