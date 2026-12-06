import { prisma } from "@/lib/db/prisma";
import { enqueueNotification } from "@/lib/notifications/send";
import { bucketCounter } from "@/lib/balance";
import { inngest } from "@/lib/inngest/client";

export const approvalReminder = inngest.createFunction(
  { id: "approval-sla-reminder", triggers: [{ cron: "0 * * * *" }] },
  async () => {
    const due = await prisma.leaveRequest.findMany({
      where: {
        status: "PENDING",
        slaDueAt: { lte: new Date() },
        remindedAt: null,
      },
      take: 50,
    });
    for (const request of due) {
      await enqueueNotification({
        userId: request.userId,
        template: "approver-reminder",
        subject: "A vacation leave request is waiting",
        body: `Request ${request.id} is past its approval SLA.`,
        entityType: "LeaveRequest",
        entityId: request.id,
        idempotencyKey: `sla-reminder:${request.id}`,
      });
      await prisma.leaveRequest.update({
        where: { id: request.id },
        data: { remindedAt: new Date() },
      });
    }
    return { reminded: due.length };
  },
);

export const expireStaleLeave = inngest.createFunction(
  { id: "expire-stale-leave", triggers: [{ cron: "15 * * * *" }] },
  async () => {
    const today = new Date();
    const utcDate = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
    const staleDates = await prisma.leaveRequestDate.findMany({
      where: {
        status: { in: ["PENDING", "WAITLISTED"] },
        date: { lt: utcDate },
      },
      take: 100,
    });
    let expired = 0;
    for (const row of staleDates) {
      await prisma.$transaction(async (tx) => {
        if (row.status === "PENDING" && row.bucket !== "NONE") {
          await tx.dailyVLAllocation.update({
            where: { id: row.allocationId },
            data: { [bucketCounter(row.bucket, "reserved")]: { decrement: 1 } },
          });
        }
        await tx.leaveRequestDate.update({
          where: { id: row.id },
          data: { status: "EXPIRED", releasedAt: new Date() },
        });
        const remaining = await tx.leaveRequestDate.count({
          where: {
            requestId: row.requestId,
            status: { in: ["PENDING", "APPROVED", "WAITLISTED"] },
          },
        });
        if (remaining === 0) {
          await tx.leaveRequest.update({
            where: { id: row.requestId },
            data: { status: "EXPIRED", expiresAt: new Date() },
          });
        }
      });
      expired += 1;
    }
    return { expired };
  },
);

export const monthlyAccrual = inngest.createFunction(
  { id: "monthly-accrual", triggers: [{ cron: "0 1 1 * *" }] },
  async () => {
    const year = new Date().getUTCFullYear();
    const rules = await prisma.accrualRule.findMany({ where: { active: true } });
    let updated = 0;
    for (const rule of rules) {
      const agents = await prisma.user.findMany({
        where: {
          siteId: rule.siteId,
          role: "AGENT",
          status: "ACTIVE",
          deletedAt: null,
          ...(rule.lobId ? { lobId: rule.lobId } : {}),
        },
        select: { id: true },
      });
      for (const agent of agents) {
        const balance = await prisma.leaveBalance.upsert({
          where: {
            userId_leaveTypeId_year: {
              userId: agent.id,
              leaveTypeId: rule.leaveTypeId,
              year,
            },
          },
          create: {
            userId: agent.id,
            leaveTypeId: rule.leaveTypeId,
            year,
            accrued: rule.amountPerMonth,
          },
          update: { accrued: { increment: rule.amountPerMonth } },
        });
        await prisma.leaveBalanceLedger.create({
          data: {
            userId: agent.id,
            leaveTypeId: rule.leaveTypeId,
            year,
            delta: rule.amountPerMonth,
            reason: "ACCRUAL",
            note: "Monthly accrual",
            balanceAfter: Number(balance.accrued),
          },
        });
        updated += 1;
      }
    }
    return { updated };
  },
);

export const inngestFunctions = [approvalReminder, expireStaleLeave, monthlyAccrual];
