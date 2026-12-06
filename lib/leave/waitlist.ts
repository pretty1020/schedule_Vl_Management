import type { ShiftBucket } from "@/generated/prisma/client";
import { availableBalance, remainingForBucket } from "@/lib/balance";
import { writeAudit } from "@/lib/audit";
import { calendarDateKey } from "@/lib/time/timezone";
import { hasDateStarted, sortWaitlist } from "./helpers";
import {
  adjustAllocation,
  adjustBalance,
  isLeaveBucket,
  lockBalance,
  markShiftLeave,
  syncRequestStatus,
  type Tx,
} from "./internal";
import { resolvePolicy } from "./policy";

/** Renumbers waitlistPosition for one allocation + bucket in promotion order. */
async function renumberWaitlist(
  tx: Tx,
  allocationId: string,
  bucket: ShiftBucket,
  priorityBySeniority: boolean,
): Promise<void> {
  const rows = await tx.leaveRequestDate.findMany({
    where: { allocationId, bucket, status: "WAITLISTED" },
    include: { user: { select: { hireDate: true } } },
  });
  const sorted = sortWaitlist(
    rows.map((row) => ({ ...row, hireDate: row.user.hireDate })),
    priorityBySeniority,
  );
  for (const [index, row] of sorted.entries()) {
    if (row.waitlistPosition !== index + 1) {
      await tx.leaveRequestDate.update({
        where: { id: row.id },
        data: { waitlistPosition: index + 1 },
      });
    }
  }
}

/**
 * Promotes the next eligible WAITLISTED date for an allocation + bucket when a slot is free.
 * Order is hire date (nulls last) when the policy prioritises seniority, otherwise queue time.
 * Candidates who are inactive, whose date has started, or who lack balance are skipped.
 * Promoted dates become PENDING (reserved) or APPROVED (used) when the policy auto-approves.
 * Caller must hold the allocation lock. Returns the promoted request id, or null.
 */
export async function promoteWaitlist(
  tx: Tx,
  allocationId: string,
  bucket: ShiftBucket,
  options: { actorId?: string | null; now?: Date } = {},
): Promise<string | null> {
  if (!isLeaveBucket(bucket)) return null;
  const now = options.now ?? new Date();

  const allocation = await tx.dailyVLAllocation.findUnique({
    where: { id: allocationId },
    include: { site: { select: { timezone: true } } },
  });
  if (!allocation) return null;
  if (remainingForBucket(allocation, bucket) <= 0) return null;

  const policy = await resolvePolicy(allocation.siteId, allocation.lobId, allocation.leaveTypeId, tx);
  if (!policy) return null;
  const timeZone = allocation.site.timezone;

  const rows = await tx.leaveRequestDate.findMany({
    where: { allocationId, bucket, status: "WAITLISTED", request: { status: "WAITLISTED" } },
    include: { user: { select: { hireDate: true, status: true, deletedAt: true } } },
  });
  const ordered = sortWaitlist(
    rows.map((row) => ({ ...row, hireDate: row.user.hireDate })),
    policy.priorityBySeniority,
  );

  for (const candidate of ordered) {
    if (candidate.user.status !== "ACTIVE" || candidate.user.deletedAt) continue;
    if (hasDateStarted(calendarDateKey(candidate.date), timeZone, now)) continue;

    const earliest = await tx.leaveRequestDate.findFirst({
      where: { requestId: candidate.requestId },
      orderBy: { date: "asc" },
      select: { date: true },
    });
    const year = (earliest ?? candidate).date.getUTCFullYear();
    const balance = await lockBalance(tx, candidate.userId, allocation.leaveTypeId, year);
    if (!balance || availableBalance(balance) < 1) continue;

    const approve = policy.autoApprove;
    await tx.leaveRequestDate.update({
      where: { id: candidate.id },
      data: { status: approve ? "APPROVED" : "PENDING", waitlistPosition: null },
    });
    await adjustAllocation(tx, allocationId, bucket, approve ? { used: 1 } : { reserved: 1 });
    await adjustBalance(tx, {
      userId: candidate.userId,
      leaveTypeId: allocation.leaveTypeId,
      year,
      ...(approve ? { usedDelta: 1 } : { pendingDelta: 1 }),
      reason: approve ? "APPROVAL" : "RESERVE",
      note: "Promoted from waitlist",
      actorId: options.actorId ?? null,
      requestId: candidate.requestId,
    });
    if (approve) {
      await markShiftLeave(tx, {
        userId: candidate.userId,
        date: candidate.date,
        bucket,
        actorId: options.actorId ?? null,
        requestId: candidate.requestId,
      });
    }

    let status = await syncRequestStatus(tx, candidate.requestId);
    if (status === "PENDING") {
      const { getApprovalHierarchy, initialApprovalStatus } = await import("@/lib/settings/approval");
      const hierarchy = await getApprovalHierarchy(allocation.siteId);
      status = initialApprovalStatus(hierarchy.leave);
      await tx.leaveRequest.update({
        where: { id: candidate.requestId },
        data: {
          status,
          slaDueAt: new Date(now.getTime() + policy.approvalSlaHours * 3_600_000),
        },
      });
    } else if (status === "APPROVED") {
      await tx.leaveRequest.update({
        where: { id: candidate.requestId },
        data: { autoApproved: true, decisionAt: now, slaDueAt: null },
      });
    }

    await renumberWaitlist(tx, allocationId, bucket, policy.priorityBySeniority);
    await writeAudit(tx, {
      actorId: options.actorId ?? null,
      action: "LEAVE_WAITLIST_PROMOTED",
      entityType: "LeaveRequest",
      entityId: candidate.requestId,
      siteId: allocation.siteId,
      lobId: allocation.lobId,
      after: {
        date: calendarDateKey(candidate.date),
        bucket,
        dateStatus: approve ? "APPROVED" : "PENDING",
        requestStatus: status,
      },
    });
    return candidate.requestId;
  }
  return null;
}
