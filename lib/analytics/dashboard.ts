import { prisma } from "@/lib/db/prisma";
import { calendarDateKey } from "@/lib/time/timezone";

export type DashboardDayPoint = {
  dateKey: string;
  approved: number;
  rejected: number;
};

export type ReasonStat = {
  reason: string;
  count: number;
};

export type DashboardSnapshot = {
  weekStart: string;
  weekEnd: string;
  activeAgents: number;
  leave: {
    approvedDays: number;
    rejectedRequests: number;
    approvedFromSlots: number;
    approvedOverride: number;
    approvedDirectorCleared: number;
    perDay: DashboardDayPoint[];
    reasons: ReasonStat[];
  };
  scheduleChanges: {
    submitted: number;
    approved: number;
    rejected: number;
    awaiting: number;
    byStatus: Array<{ status: string; count: number }>;
  };
};

function mondayOf(dateKey: string): Date {
  const [y, m, d] = dateKey.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  const day = date.getUTCDay();
  const offset = day === 0 ? -6 : 1 - day;
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + offset));
}

function weekKeys(monday: Date): string[] {
  const keys: string[] = [];
  for (let i = 0; i < 7; i += 1) {
    keys.push(
      calendarDateKey(
        new Date(Date.UTC(monday.getUTCFullYear(), monday.getUTCMonth(), monday.getUTCDate() + i)),
      ),
    );
  }
  return keys;
}

function normalizeReason(reason: string | null | undefined): string {
  const text = reason?.trim();
  if (!text) return "(No reason given)";
  return text.length > 64 ? `${text.slice(0, 61)}…` : text;
}

export async function loadDashboardSnapshot(input: {
  siteId: string;
  lobIds: string[];
  weekInput: string;
}): Promise<DashboardSnapshot> {
  const weekStart = mondayOf(input.weekInput);
  const keys = weekKeys(weekStart);
  const weekEnd = new Date(
    Date.UTC(weekStart.getUTCFullYear(), weekStart.getUTCMonth(), weekStart.getUTCDate() + 6),
  );
  const weekStartKey = calendarDateKey(weekStart);
  const weekEndKey = calendarDateKey(weekEnd);
  const dates = keys.map((key) => {
    const [y, m, d] = key.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d));
  });

  if (input.lobIds.length === 0) {
    return {
      weekStart: weekStartKey,
      weekEnd: weekEndKey,
      activeAgents: 0,
      leave: {
        approvedDays: 0,
        rejectedRequests: 0,
        approvedFromSlots: 0,
        approvedOverride: 0,
        approvedDirectorCleared: 0,
        perDay: keys.map((dateKey) => ({ dateKey, approved: 0, rejected: 0 })),
        reasons: [],
      },
      scheduleChanges: {
        submitted: 0,
        approved: 0,
        rejected: 0,
        awaiting: 0,
        byStatus: [],
      },
    };
  }

  const lobFilter = { lobId: { in: input.lobIds } };

  const [activeAgents, leaveDates, decidedRequests, scheduleChanges] = await Promise.all([
    prisma.user.count({
      where: {
        siteId: input.siteId,
        role: "AGENT",
        status: "ACTIVE",
        deletedAt: null,
        lobId: { in: input.lobIds },
      },
    }),
    prisma.leaveRequestDate.findMany({
      where: {
        siteId: input.siteId,
        ...lobFilter,
        date: { in: dates },
        status: { in: ["APPROVED", "REJECTED"] },
      },
      select: {
        date: true,
        status: true,
        request: {
          select: {
            needsOverride: true,
            directorApproved: true,
            reason: true,
            decisionNote: true,
            status: true,
          },
        },
      },
    }),
    prisma.leaveRequest.findMany({
      where: {
        siteId: input.siteId,
        ...lobFilter,
        status: { in: ["APPROVED", "REJECTED"] },
        OR: [
          { decisionAt: { gte: weekStart, lte: new Date(weekEnd.getTime() + 86_400_000 - 1) } },
          {
            dates: {
              some: {
                date: { in: dates },
                status: { in: ["APPROVED", "REJECTED"] },
              },
            },
          },
        ],
      },
      select: {
        status: true,
        reason: true,
        decisionNote: true,
        needsOverride: true,
        directorApproved: true,
      },
    }),
    prisma.scheduleChangeRequest.findMany({
      where: {
        siteId: input.siteId,
        ...lobFilter,
        OR: [
          { createdAt: { gte: weekStart, lte: new Date(weekEnd.getTime() + 86_400_000 - 1) } },
          { assignment: { date: { in: dates } } },
        ],
      },
      select: { status: true },
    }),
  ]);

  const perDayMap = new Map<string, DashboardDayPoint>(
    keys.map((dateKey) => [dateKey, { dateKey, approved: 0, rejected: 0 }]),
  );

  let approvedFromSlots = 0;
  let approvedOverride = 0;
  let approvedDirectorCleared = 0;

  for (const row of leaveDates) {
    const dateKey = calendarDateKey(row.date);
    const bucket = perDayMap.get(dateKey);
    if (!bucket) continue;
    if (row.status === "APPROVED") {
      bucket.approved += 1;
      if (row.request.needsOverride || row.request.directorApproved) {
        approvedOverride += 1;
        if (row.request.directorApproved) approvedDirectorCleared += 1;
      } else {
        approvedFromSlots += 1;
      }
    } else if (row.status === "REJECTED") {
      bucket.rejected += 1;
    }
  }

  const reasonCounts = new Map<string, number>();
  for (const request of decidedRequests) {
    const label = normalizeReason(request.reason ?? request.decisionNote);
    reasonCounts.set(label, (reasonCounts.get(label) ?? 0) + 1);
  }
  const reasons = [...reasonCounts.entries()]
    .map(([reason, count]) => ({ reason, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 8);

  const statusCounts = new Map<string, number>();
  for (const row of scheduleChanges) {
    statusCounts.set(row.status, (statusCounts.get(row.status) ?? 0) + 1);
  }
  const byStatus = [...statusCounts.entries()]
    .map(([status, count]) => ({ status, count }))
    .sort((a, b) => b.count - a.count);

  const approvedDays = [...perDayMap.values()].reduce((sum, day) => sum + day.approved, 0);
  const rejectedOnDays = [...perDayMap.values()].reduce((sum, day) => sum + day.rejected, 0);
  const rejectedRequests = decidedRequests.filter((row) => row.status === "REJECTED").length;

  return {
    weekStart: weekStartKey,
    weekEnd: weekEndKey,
    activeAgents,
    leave: {
      approvedDays,
      rejectedRequests: Math.max(rejectedRequests, rejectedOnDays),
      approvedFromSlots,
      approvedOverride,
      approvedDirectorCleared,
      perDay: keys.map((key) => perDayMap.get(key)!),
      reasons,
    },
    scheduleChanges: {
      submitted: scheduleChanges.length,
      approved: statusCounts.get("APPROVED") ?? 0,
      rejected: statusCounts.get("REJECTED") ?? 0,
      awaiting:
        (statusCounts.get("AWAITING_OPS") ?? 0) +
        (statusCounts.get("AWAITING_SCHEDULER") ?? 0) +
        (statusCounts.get("AWAITING_DIRECTOR") ?? 0) +
        (statusCounts.get("PENDING") ?? 0),
      byStatus,
    },
  };
}
