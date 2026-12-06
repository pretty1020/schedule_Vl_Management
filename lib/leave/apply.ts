import { Prisma } from "@/generated/prisma/client";
import type {
  DailyVLAllocation,
  LeaveRequest,
  LeaveRequestDate,
  LeaveRequestStatus,
  PrismaClient,
  ShiftBucket,
} from "@/generated/prisma/client";
import { writeAudit } from "@/lib/audit";
import { availableBalance } from "@/lib/balance";
import { prisma } from "@/lib/db/prisma";
import { calendarDateKey } from "@/lib/time/timezone";
import { LeaveError, type LeaveViolation } from "./errors";
import {
  dateKeyToDate,
  deriveRequestStatus,
  meetsNotice,
  normalizeDateKeys,
  remainingSlots,
  resolveDateOutcome,
  siteTodayKey,
  type DateOutcome,
} from "./helpers";
import {
  adjustAllocation,
  adjustBalance,
  isLeaveBucket,
  lockBalance,
  lockRows,
  markShiftLeave,
  TX_OPTIONS,
  type Tx,
} from "./internal";
import { resolvePolicy, snapshotPolicy } from "./policy";
import { getApprovalHierarchy, initialLeaveStatusForRequester } from "@/lib/settings/approval";

export type ApplyVacationLeaveInput = {
  userId: string;
  /** yyyy-MM-dd calendar dates in the site's timezone. */
  dates: string[];
  reason?: string | null;
  idempotencyKey: string;
};

export type ApplyVacationLeaveOptions = {
  client?: PrismaClient;
  now?: Date;
};

export type ApplyVacationLeaveResult = {
  request: LeaveRequest;
  dates: LeaveRequestDate[];
  /** True when the idempotency key matched an earlier request and nothing was written. */
  idempotentReplay: boolean;
};

type DatePlan = {
  key: string;
  date: Date;
  bucket: ShiftBucket;
  allocation: DailyVLAllocation;
  outcome: Exclude<DateOutcome, "UNAVAILABLE">;
};

async function loadReplay(
  db: PrismaClient | Tx,
  userId: string,
  idempotencyKey: string,
): Promise<ApplyVacationLeaveResult | null> {
  const existing = await db.leaveRequest.findUnique({
    where: { idempotencyKey },
    include: { dates: { orderBy: { date: "asc" } } },
  });
  if (!existing) return null;
  if (existing.userId !== userId) {
    throw new LeaveError("IDEMPOTENCY_CONFLICT", "This idempotency key belongs to another request.");
  }
  const { dates, ...request } = existing;
  return { request, dates, idempotentReplay: true };
}

export async function applyVacationLeave(
  input: ApplyVacationLeaveInput,
  options: ApplyVacationLeaveOptions = {},
): Promise<ApplyVacationLeaveResult> {
  const db = options.client ?? prisma;
  const keys = normalizeDateKeys(input.dates);
  const idempotencyKey = input.idempotencyKey.trim();
  if (!idempotencyKey) throw new LeaveError("INVALID_INPUT", "An idempotency key is required.");
  const reason = input.reason?.trim() || null;

  const replay = await loadReplay(db, input.userId, idempotencyKey);
  if (replay) return replay;

  try {
    return await db.$transaction((tx) => apply(tx, { ...input, idempotencyKey, reason }, keys, options.now ?? new Date()), TX_OPTIONS);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      // Lost a race: either the same key was submitted twice, or the user got a conflicting date meanwhile.
      const raced = await loadReplay(db, input.userId, idempotencyKey);
      if (raced) return raced;
      throw new LeaveError("DATE_CONFLICT", "You already have leave on one of these dates.");
    }
    throw error;
  }
}

async function apply(
  tx: Tx,
  input: { userId: string; reason: string | null; idempotencyKey: string },
  keys: string[],
  now: Date,
): Promise<ApplyVacationLeaveResult> {
  const user = await tx.user.findUnique({
    where: { id: input.userId },
    include: { site: true, lob: true, team: true },
  });
  if (!user || user.deletedAt) throw new LeaveError("USER_NOT_FOUND", "User not found.");
  if (user.status !== "ACTIVE") throw new LeaveError("USER_INACTIVE", "Only active users can request leave.");
  if (!user.lob || !user.team || user.lob.deletedAt || user.team.deletedAt) {
    throw new LeaveError("USER_INACTIVE", "User must belong to an active LOB and team to request leave.");
  }
  const { site, lob, team } = user;
  const isAgent = user.role === "AGENT";
  const timeZone = site.timezone || "Asia/Manila";

  const leaveType = await tx.leaveType.findUnique({
    where: { siteId_code: { siteId: site.id, code: "VL" } },
  });
  if (!leaveType || !leaveType.active || !leaveType.requiresAllocation) {
    throw new LeaveError("LEAVE_TYPE_UNAVAILABLE", "Vacation leave is not available for this site.");
  }
  const policy = await resolvePolicy(site.id, lob.id, leaveType.id, tx);
  if (!policy) throw new LeaveError("POLICY_NOT_FOUND", "No active vacation leave policy applies to you.");

  const dateObjs = keys.map(dateKeyToDate);
  const scopeFilter = [{ lobId: null }, { lobId: lob.id }];

  const [blackouts, holidays, shifts, conflicts] = await Promise.all([
    tx.blackoutDate.findMany({
      where: { siteId: site.id, deletedAt: null, date: { in: dateObjs }, OR: scopeFilter },
      select: { date: true, reason: true },
    }),
    tx.holiday.findMany({
      where: { siteId: site.id, deletedAt: null, date: { in: dateObjs }, OR: scopeFilter },
      select: { date: true, name: true },
    }),
    tx.shiftAssignment.findMany({
      where: { userId: user.id, date: { in: dateObjs }, voidedAt: null },
    }),
    tx.leaveRequestDate.findMany({
      where: { userId: user.id, date: { in: dateObjs }, status: { in: ["PENDING", "APPROVED", "WAITLISTED"] } },
      select: { date: true },
    }),
  ]);
  const blackoutByKey = new Map(blackouts.map((b) => [calendarDateKey(b.date), b.reason]));
  const holidayByKey = new Map(holidays.map((h) => [calendarDateKey(h.date), h.name]));
  const shiftByKey = new Map(shifts.map((s) => [calendarDateKey(s.date), s]));
  const conflictKeys = new Set(conflicts.map((c) => calendarDateKey(c.date)));
  const todayKey = siteTodayKey(now, timeZone);

  const violations: LeaveViolation[] = [];
  const buckets = new Map<string, ShiftBucket>();

  for (const key of keys) {
    const fail = (code: LeaveViolation["code"], message: string) => violations.push({ date: key, code, message });

    if (conflictKeys.has(key)) {
      fail("DATE_CONFLICT", "You already have a pending, approved or waitlisted leave on this date.");
      continue;
    }
    if (!meetsNotice(todayKey, key, policy.minNoticeDays)) {
      fail("INSUFFICIENT_NOTICE", `Leave needs at least ${policy.minNoticeDays} day(s) notice.`);
      continue;
    }
    const blackout = blackoutByKey.get(key);
    if (blackout !== undefined) {
      fail("BLACKOUT", `Blackout date: ${blackout}.`);
      continue;
    }
    const holiday = holidayByKey.get(key);
    if (holiday !== undefined && !policy.allowOnHoliday) {
      fail("HOLIDAY", `Holiday: ${holiday}.`);
      continue;
    }
    const shift = shiftByKey.get(key);
    if (!shift) {
      if (isAgent) {
        fail("NO_SHIFT", "No schedule is published for this date.");
        continue;
      }
      // Staff (non-agent) leave uses the MID VL pool when they have no published shift.
      buckets.set(key, "MID");
      continue;
    }
    if (shift.shiftType === "RDO") {
      fail("SHIFT_NOT_ELIGIBLE", "Vacation leave cannot be requested on a rest day (RDO).");
      continue;
    }
    if (shift.shiftType === "WORK") {
      if (!isLeaveBucket(shift.bucket)) {
        fail("SHIFT_NOT_ELIGIBLE", "Your shift on this date has no opener, mid or closer bucket.");
        continue;
      }
      buckets.set(key, shift.bucket);
    } else if (shift.shiftType === "HOLIDAY" && policy.allowOnHoliday) {
      buckets.set(key, "NONE");
    } else if (shift.shiftType === "LEAVE") {
      fail("DATE_CONFLICT", "This date is already marked as leave on your schedule.");
    } else {
      fail("SHIFT_NOT_ELIGIBLE", `Leave cannot be filed on a ${shift.shiftType} day.`);
    }
  }
  if (violations.length > 0) throw LeaveError.fromViolations(violations);

  // Allocations: lock them (id order) before reading remaining slots.
  const allocationIds = await tx.dailyVLAllocation.findMany({
    where: { lobId: lob.id, leaveTypeId: leaveType.id, date: { in: dateObjs } },
    select: { id: true, date: true },
  });
  const allocatedKeys = new Set(allocationIds.map((a) => calendarDateKey(a.date)));
  for (const key of keys) {
    if (!allocatedKeys.has(key)) {
      violations.push({ date: key, code: "NO_ALLOCATION", message: "Vacation slots are not open for this date." });
    }
  }
  if (violations.length > 0) throw LeaveError.fromViolations(violations);

  await lockRows(tx, "daily_vl_allocations", allocationIds.map((a) => a.id));
  const allocations = await tx.dailyVLAllocation.findMany({ where: { id: { in: allocationIds.map((a) => a.id) } } });
  const allocationByKey = new Map(allocations.map((a) => [calendarDateKey(a.date), a]));

  const year = dateObjs[0]!.getUTCFullYear();
  const balance = await lockBalance(tx, user.id, leaveType.id, year);
  const available = balance ? availableBalance(balance) : 0;
  if (!balance || available < keys.length) {
    throw new LeaveError(
      "INSUFFICIENT_BALANCE",
      `Not enough vacation balance: ${keys.length} day(s) requested, ${Math.max(0, available)} available.`,
    );
  }

  const plans: DatePlan[] = [];
  for (const key of keys) {
    const allocation = allocationByKey.get(key)!;
    const bucket = buckets.get(key)!;
    // RDO / holiday leave consumes no bucket slot.
    const outcome = isLeaveBucket(bucket)
      ? resolveDateOutcome({
          remaining: remainingSlots(allocation, bucket),
          waitlistEnabled: policy.waitlistEnabled,
          autoApprove: policy.autoApprove,
        })
      : resolveDateOutcome({ remaining: 1, waitlistEnabled: false, autoApprove: policy.autoApprove });
    if (outcome === "UNAVAILABLE") {
      violations.push({ date: key, code: "NO_SLOTS", message: `No ${bucket} slots remain and the waitlist is off.` });
      continue;
    }
    plans.push({ key, date: dateObjs[keys.indexOf(key)]!, bucket, allocation, outcome });
  }
  if (violations.length > 0) throw LeaveError.fromViolations(violations);

  let status: LeaveRequestStatus = deriveRequestStatus(plans.map((p) => p.outcome));
  const approvedCount = plans.filter((p) => p.outcome === "APPROVED").length;
  const pendingCount = plans.filter((p) => p.outcome === "PENDING").length;
  const allApproved = approvedCount === plans.length;

  if (status === "PENDING") {
    const hierarchy = await getApprovalHierarchy(site.id);
    // Agents → Scheduling/WFM only. Non-agents → supervisor first when assigned.
    status = initialLeaveStatusForRequester(user.role, hierarchy.leave, Boolean(user.supervisorId));
  }

  const awaitingDecision =
    status === "AWAITING_SUPERVISOR" ||
    status === "AWAITING_OPS" ||
    status === "AWAITING_SCHEDULER";

  const request = await tx.leaveRequest.create({
    data: {
      userId: user.id,
      siteId: site.id,
      lobId: lob.id,
      teamId: team.id,
      leaveTypeId: leaveType.id,
      status,
      reason: input.reason,
      autoApproved: allApproved,
      decisionAt: allApproved ? now : null,
      idempotencyKey: input.idempotencyKey,
      policySnapshot: snapshotPolicy(policy, timeZone),
      submittedAt: now,
      slaDueAt: awaitingDecision ? new Date(now.getTime() + policy.approvalSlaHours * 3_600_000) : null,
    },
  });

  const queueAhead = new Map<string, number>();
  for (const plan of plans) {
    let waitlistPosition: number | null = null;
    if (plan.outcome === "WAITLISTED") {
      const slotKey = `${plan.allocation.id}:${plan.bucket}`;
      if (!queueAhead.has(slotKey)) {
        queueAhead.set(
          slotKey,
          await tx.leaveRequestDate.count({
            where: { allocationId: plan.allocation.id, bucket: plan.bucket, status: "WAITLISTED" },
          }),
        );
      }
      waitlistPosition = queueAhead.get(slotKey)! + 1;
      queueAhead.set(slotKey, waitlistPosition);
    }
    await tx.leaveRequestDate.create({
      data: {
        requestId: request.id,
        userId: user.id,
        siteId: site.id,
        lobId: lob.id,
        date: plan.date,
        bucket: plan.bucket,
        allocationId: plan.allocation.id,
        status: plan.outcome,
        queuedAt: plan.outcome === "WAITLISTED" ? now : null,
        waitlistPosition,
      },
    });
    if (plan.outcome === "PENDING") {
      await adjustAllocation(tx, plan.allocation.id, plan.bucket, { reserved: 1 });
    } else if (plan.outcome === "APPROVED") {
      await adjustAllocation(tx, plan.allocation.id, plan.bucket, { used: 1 });
      await markShiftLeave(tx, {
        userId: user.id,
        date: plan.date,
        bucket: plan.bucket,
        actorId: null,
        requestId: request.id,
      });
    }
  }

  if (pendingCount > 0) {
    await adjustBalance(tx, {
      userId: user.id,
      leaveTypeId: leaveType.id,
      year,
      pendingDelta: pendingCount,
      reason: "RESERVE",
      note: `Vacation leave requested: ${keys.join(", ")}`,
      actorId: user.id,
      requestId: request.id,
    });
  }
  if (approvedCount > 0) {
    await adjustBalance(tx, {
      userId: user.id,
      leaveTypeId: leaveType.id,
      year,
      usedDelta: approvedCount,
      reason: "APPROVAL",
      note: "Auto-approved by policy",
      actorId: user.id,
      requestId: request.id,
    });
  }

  await writeAudit(tx, {
    actorId: user.id,
    actorRole: user.role,
    action: "LEAVE_APPLIED",
    entityType: "LeaveRequest",
    entityId: request.id,
    siteId: site.id,
    lobId: lob.id,
    reason: input.reason,
    after: {
      status,
      autoApproved: allApproved,
      dates: plans.map((p) => ({ date: p.key, bucket: p.bucket, status: p.outcome })),
    },
  });

  const dates = await tx.leaveRequestDate.findMany({ where: { requestId: request.id }, orderBy: { date: "asc" } });
  const fresh = await tx.leaveRequest.findUniqueOrThrow({ where: { id: request.id } });
  return { request: fresh, dates, idempotentReplay: false };
}
