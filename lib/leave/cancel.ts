import type { LeaveRequest, PrismaClient } from "@/generated/prisma/client";
import { writeAudit } from "@/lib/audit";
import { prisma } from "@/lib/db/prisma";
import { LeaveError } from "./errors";
import { hasDateStarted } from "./helpers";
import {
  dateKeyOf,
  lockBalance,
  lockRows,
  releaseRequestDates,
  syncRequestStatus,
  TX_OPTIONS,
  type Tx,
} from "./internal";
import { promoteWaitlist } from "./waitlist";

export type CancelLeaveInput = {
  requestId: string;
  /** The requesting agent. Only the owner can cancel through this service. */
  userId: string;
  reason?: string | null;
};

export type CancelLeaveResult = {
  request: LeaveRequest;
  promotedRequestIds: string[];
};

export async function cancelLeaveRequest(
  input: CancelLeaveInput,
  options: { client?: PrismaClient; now?: Date } = {},
): Promise<CancelLeaveResult> {
  const db = options.client ?? prisma;
  const now = options.now ?? new Date();
  return db.$transaction((tx) => cancel(tx, input, now), TX_OPTIONS);
}

/** Alias of `cancelLeaveRequest` for agent-facing callers. */
export const cancelOwnLeaveRequest = cancelLeaveRequest;

async function cancel(tx: Tx, input: CancelLeaveInput, now: Date): Promise<CancelLeaveResult> {
  const preview = await tx.leaveRequest.findUnique({
    where: { id: input.requestId },
    include: { dates: { select: { allocationId: true } } },
  });
  if (!preview) throw new LeaveError("NOT_FOUND", "Leave request not found.");
  if (preview.userId !== input.userId) {
    throw new LeaveError("FORBIDDEN", "You can only cancel your own leave requests.");
  }

  // Lock order: allocations, request, balance.
  await lockRows(tx, "daily_vl_allocations", preview.dates.map((d) => d.allocationId));
  await lockRows(tx, "leave_requests", [preview.id]);
  const request = await tx.leaveRequest.findUniqueOrThrow({
    where: { id: preview.id },
    include: { dates: { orderBy: { date: "asc" } }, site: { select: { timezone: true } } },
  });
  const cancellable =
    request.status === "PENDING" ||
    request.status === "AWAITING_SUPERVISOR" ||
    request.status === "AWAITING_OPS" ||
    request.status === "AWAITING_SCHEDULER" ||
    request.status === "AWAITING_DIRECTOR" ||
    request.status === "WAITLISTED" ||
    request.status === "APPROVED";
  if (!cancellable) {
    throw new LeaveError("INVALID_STATE", `A ${request.status.toLowerCase()} request cannot be cancelled.`);
  }

  const timeZone = request.site.timezone || "Asia/Manila";
  const approved = request.dates.filter((d) => d.status === "APPROVED");
  if (approved.length > 0) {
    const earliest = dateKeyOf(approved[0]!.date);
    if (hasDateStarted(earliest, timeZone, now)) {
      throw new LeaveError(
        "TOO_LATE_TO_CANCEL",
        `Approved leave cannot be cancelled once ${earliest} has started (site time).`,
      );
    }
  }

  const year = request.dates[0]!.date.getUTCFullYear();
  await lockBalance(tx, request.userId, request.leaveTypeId, year);

  const note = input.reason?.trim() || null;
  const wasStatus = request.status;
  const freed = await releaseRequestDates(tx, {
    request,
    dates: request.dates,
    finalStatus: "CANCELLED",
    year,
    actorId: input.userId,
    note: note ?? "Cancelled by agent",
    now,
  });
  await syncRequestStatus(tx, request.id, { cancelledAt: now, slaDueAt: null });

  const promotedRequestIds: string[] = [];
  for (const slot of freed) {
    const promoted = await promoteWaitlist(tx, slot.allocationId, slot.bucket, { actorId: input.userId, now });
    if (promoted) promotedRequestIds.push(promoted);
  }

  const actor = await tx.user.findUnique({ where: { id: input.userId }, select: { role: true } });
  await writeAudit(tx, {
    actorId: input.userId,
    actorRole: actor?.role ?? null,
    action: "LEAVE_CANCELLED",
    entityType: "LeaveRequest",
    entityId: request.id,
    siteId: request.siteId,
    lobId: request.lobId,
    reason: note,
    before: { status: wasStatus },
    after: { status: "CANCELLED", promotedRequestIds },
  });

  const fresh = await tx.leaveRequest.findUniqueOrThrow({ where: { id: request.id } });
  return { request: fresh, promotedRequestIds };
}
