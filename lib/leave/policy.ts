import { prisma } from "@/lib/db/prisma";
import type { LeavePolicy, Prisma, PrismaClient } from "@/generated/prisma/client";

type Db = PrismaClient | Prisma.TransactionClient;

/**
 * Active policy for a site / LOB / leave type. A LOB-scoped policy wins over the site-wide one.
 * Returns null when neither exists.
 */
export async function resolvePolicy(
  siteId: string,
  lobId: string | null | undefined,
  leaveTypeId: string,
  db: Db = prisma,
): Promise<LeavePolicy | null> {
  const policies = await db.leavePolicy.findMany({
    where: {
      siteId,
      leaveTypeId,
      active: true,
      OR: lobId ? [{ lobId }, { lobId: null }] : [{ lobId: null }],
    },
  });
  if (lobId) {
    const scoped = policies.find((policy) => policy.lobId === lobId);
    if (scoped) return scoped;
  }
  return policies.find((policy) => policy.lobId === null) ?? null;
}

export function snapshotPolicy(policy: LeavePolicy, timeZone: string): Prisma.InputJsonObject {
  return {
    policyId: policy.id,
    scope: policy.lobId ? "LOB" : "SITE",
    lobId: policy.lobId,
    timeZone,
    minNoticeDays: policy.minNoticeDays,
    maxConsecutiveDays: policy.maxConsecutiveDays,
    maxPerMonth: policy.maxPerMonth,
    autoApprove: policy.autoApprove,
    waitlistEnabled: policy.waitlistEnabled,
    allowOnRdo: policy.allowOnRdo,
    allowOnHoliday: policy.allowOnHoliday,
    priorityBySeniority: policy.priorityBySeniority,
    approvalSlaHours: policy.approvalSlaHours,
    escalationHours: policy.escalationHours,
  };
}
