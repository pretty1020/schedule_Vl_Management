import type { LeaveRequest, PrismaClient, Role } from "@/generated/prisma/client";
import { writeAudit } from "@/lib/audit";
import { hasPermission, isUnrestrictedAdmin, scopeAllows, type ScopeGrant } from "@/lib/auth/permissions";
import { prisma } from "@/lib/db/prisma";
import { LeaveError } from "./errors";
import { siteTodayKey } from "./helpers";
import {
  adjustAllocation,
  adjustBalance,
  dateKeyOf,
  isLeaveBucket,
  lockBalance,
  lockRows,
  markShiftLeave,
  releaseRequestDates,
  syncRequestStatus,
  TX_OPTIONS,
  type Tx,
} from "./internal";
import { promoteWaitlist } from "./waitlist";

export type DecideLeaveInput = {
  requestId: string;
  decisionById: string;
  /** Required when rejecting. */
  note?: string | null;
};

export type DecideLeaveResult = {
  request: LeaveRequest;
  promotedRequestIds: string[];
};

type Decision = "APPROVE" | "REJECT";

export function approveLeaveRequest(
  input: DecideLeaveInput,
  options: { client?: PrismaClient; now?: Date } = {},
): Promise<DecideLeaveResult> {
  return decideLeaveRequest({ ...input, decision: "APPROVE" }, options);
}

export function rejectLeaveRequest(
  input: DecideLeaveInput,
  options: { client?: PrismaClient; now?: Date } = {},
): Promise<DecideLeaveResult> {
  return decideLeaveRequest({ ...input, decision: "REJECT" }, options);
}

export async function decideLeaveRequest(
  rawInput: DecideLeaveInput & {
    decision: Decision | "APPROVED" | "REJECTED";
    /** Alias for `note`. */
    decisionNote?: string | null;
    /** Accepted for caller convenience; the role is always read from the database. */
    decisionByRole?: Role;
  },
  options: { client?: PrismaClient; now?: Date } = {},
): Promise<DecideLeaveResult> {
  const db = options.client ?? prisma;
  const now = options.now ?? new Date();
  const input = {
    requestId: rawInput.requestId,
    decisionById: rawInput.decisionById,
    decision: (rawInput.decision === "APPROVED" || rawInput.decision === "APPROVE" ? "APPROVE" : "REJECT") as Decision,
  };
  const note = (rawInput.note ?? rawInput.decisionNote)?.trim() || null;
  if (input.decision === "REJECT" && !note) {
    throw new LeaveError("INVALID_INPUT", "A reason is required to reject a leave request.");
  }
  return db.$transaction((tx) => decide(tx, { ...input, note }, now), TX_OPTIONS);
}

async function loadDecider(tx: Tx, decisionById: string): Promise<{ id: string; role: Role; grants: ScopeGrant[] }> {
  const decider = await tx.user.findUnique({
    where: { id: decisionById },
    select: { id: true, role: true, status: true, deletedAt: true },
  });
  if (!decider || decider.deletedAt || decider.status !== "ACTIVE") {
    throw new LeaveError("FORBIDDEN", "Decision maker is not an active user.");
  }
  if (!hasPermission(decider.role, "leave:decide")) {
    throw new LeaveError("FORBIDDEN", "You do not have permission to decide leave requests.");
  }
  const rows = await tx.userScope.findMany({
    where: { userId: decider.id },
    select: { siteId: true, lobId: true, teamId: true },
  });
  return { id: decider.id, role: decider.role, grants: rows };
}

async function decide(
  tx: Tx,
  input: DecideLeaveInput & { decision: Decision; note: string | null },
  now: Date,
): Promise<DecideLeaveResult> {
  const decider = await loadDecider(tx, input.decisionById);

  const preview = await tx.leaveRequest.findUnique({
    where: { id: input.requestId },
    include: { dates: { select: { allocationId: true } } },
  });
  if (!preview) throw new LeaveError("NOT_FOUND", "Leave request not found.");
  const allowed = scopeAllows(
    decider.grants,
    { siteId: preview.siteId, lobId: preview.lobId, teamId: preview.teamId },
    isUnrestrictedAdmin(decider.role, decider.grants),
  );
  if (!allowed) throw new LeaveError("FORBIDDEN", "This request is outside your LOB scope.");
  if (preview.userId === decider.id) {
    throw new LeaveError("FORBIDDEN", "You cannot decide your own leave request.");
  }

  // Lock order: allocations, request, balance.
  await lockRows(tx, "daily_vl_allocations", preview.dates.map((d) => d.allocationId));
  await lockRows(tx, "leave_requests", [preview.id]);
  const request = await tx.leaveRequest.findUniqueOrThrow({
    where: { id: preview.id },
    include: { dates: { orderBy: { date: "asc" } }, site: { select: { timezone: true } } },
  });
  const year = request.dates[0]!.date.getUTCFullYear();
  await lockBalance(tx, request.userId, request.leaveTypeId, year);

  const promotedRequestIds: string[] = [];
  const before = { status: request.status };

  if (input.decision === "APPROVE") {
    const approvable =
      request.status === "PENDING" ||
      request.status === "AWAITING_SUPERVISOR" ||
      request.status === "AWAITING_OPS" ||
      request.status === "AWAITING_SCHEDULER" ||
      request.status === "AWAITING_DIRECTOR";
    if (!approvable) {
      throw new LeaveError("INVALID_STATE", `Only pending requests can be approved (this one is ${request.status.toLowerCase()}).`);
    }
    const pending = request.dates.filter((d) => d.status === "PENDING");
    const todayKey = siteTodayKey(now, request.site.timezone || "Asia/Manila");
    const past = pending.find((d) => dateKeyOf(d.date) < todayKey);
    if (past) {
      throw new LeaveError("DATE_PASSED", `${dateKeyOf(past.date)} is already in the past; reject the request instead.`);
    }

    for (const row of pending) {
      await adjustAllocation(tx, row.allocationId, row.bucket, { reserved: -1, used: 1 });
      await tx.leaveRequestDate.update({ where: { id: row.id }, data: { status: "APPROVED" } });
      if (isLeaveBucket(row.bucket)) {
        await markShiftLeave(tx, {
          userId: request.userId,
          date: row.date,
          bucket: row.bucket,
          actorId: decider.id,
          requestId: request.id,
        });
      }
    }
    // Pending days become used days: available balance is unchanged, the ledger records the approval.
    await adjustBalance(tx, {
      userId: request.userId,
      leaveTypeId: request.leaveTypeId,
      year,
      pendingDelta: -pending.length,
      usedDelta: pending.length,
      reason: "APPROVAL",
      note: input.note ?? "Approved",
      actorId: decider.id,
      requestId: request.id,
    });
    await syncRequestStatus(tx, request.id, {
      decisionById: decider.id,
      decisionNote: input.note,
      decisionAt: now,
      slaDueAt: null,
    });
  } else {
    const rejectable =
      request.status === "PENDING" ||
      request.status === "AWAITING_SUPERVISOR" ||
      request.status === "AWAITING_OPS" ||
      request.status === "AWAITING_SCHEDULER" ||
      request.status === "AWAITING_DIRECTOR" ||
      request.status === "WAITLISTED";
    if (!rejectable) {
      throw new LeaveError("INVALID_STATE", `Only pending or waitlisted requests can be rejected (this one is ${request.status.toLowerCase()}).`);
    }
    const freed = await releaseRequestDates(tx, {
      request,
      dates: request.dates,
      finalStatus: "REJECTED",
      year,
      actorId: decider.id,
      note: input.note,
      now,
    });
    await syncRequestStatus(tx, request.id, {
      decisionById: decider.id,
      decisionNote: input.note,
      decisionAt: now,
      slaDueAt: null,
    });
    for (const slot of freed) {
      const promoted = await promoteWaitlist(tx, slot.allocationId, slot.bucket, { actorId: decider.id, now });
      if (promoted) promotedRequestIds.push(promoted);
    }
  }

  const fresh = await tx.leaveRequest.findUniqueOrThrow({ where: { id: request.id } });
  await writeAudit(tx, {
    actorId: decider.id,
    actorRole: decider.role,
    action: input.decision === "APPROVE" ? "LEAVE_APPROVED" : "LEAVE_REJECTED",
    entityType: "LeaveRequest",
    entityId: request.id,
    siteId: request.siteId,
    lobId: request.lobId,
    reason: input.note,
    before,
    after: { status: fresh.status, promotedRequestIds },
  });
  return { request: fresh, promotedRequestIds };
}
