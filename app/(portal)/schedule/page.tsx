import Link from "next/link";
import { SupervisorCard } from "@/components/supervisor-card";
import { requireUser } from "@/lib/auth/guard";
import { prisma } from "@/lib/db/prisma";
import { loadUserProfile } from "@/lib/profile/supervisor";
import { calendarDateKey, formatInSiteZone, DEFAULT_TIMEZONE } from "@/lib/time/timezone";
import { Badge, DataTable, PageHeader, Panel, StatCard, secondaryLinkClassName } from "@/components/ui";

function shiftWindow(fromKey: string) {
  const [y, m, d] = fromKey.split("-").map(Number);
  const start = new Date(Date.UTC(y, m - 1, d));
  const end = new Date(Date.UTC(y, m - 1, d + 13));
  const prev = new Date(Date.UTC(y, m - 1, d - 14));
  const next = new Date(Date.UTC(y, m - 1, d + 14));
  return {
    start,
    end,
    prevKey: calendarDateKey(prev),
    nextKey: calendarDateKey(next),
  };
}

function formatShiftClock(value: Date | null) {
  if (!value) return "—";
  return formatInSiteZone(value, DEFAULT_TIMEZONE, "HH:mm");
}

export default async function SchedulePage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string }>;
}) {
  const user = await requireUser();
  const { from } = await searchParams;
  const startKey = from && /^\d{4}-\d{2}-\d{2}$/.test(from) ? from : "2026-12-01";
  const { start, end, prevKey, nextKey } = shiftWindow(startKey);

  const [shifts, profile] = await Promise.all([
    prisma.shiftAssignment.findMany({
      where: {
        userId: user.id,
        voidedAt: null,
        date: { gte: start, lte: end },
      },
      orderBy: { date: "asc" },
    }),
    loadUserProfile(user.id),
  ]);

  const workCount = shifts.filter((shift) => shift.shiftType === "WORK").length;
  const leaveCount = shifts.filter((shift) => shift.shiftType === "LEAVE").length;
  const rdoCount = shifts.filter((shift) => shift.shiftType === "RDO").length;

  return (
    <>
      <PageHeader
        eyebrow="Workspace"
        title="My schedule"
        description="Two-week view of shifts, RDOs, holidays, and approved leave. Times shown in Asia/Manila."
        actions={
          <div className="flex flex-wrap gap-2">
            <Link href="/profile" className={secondaryLinkClassName()}>
              My profile
            </Link>
            <Link href="/availability" className={secondaryLinkClassName()}>
              Request VL
            </Link>
            <Link href="/swaps" className={secondaryLinkClassName()}>
              Shift swap
            </Link>
            <Link href="/schedule-changes" className={secondaryLinkClassName()}>
              Schedule change
            </Link>
            <Link href={`/schedule?from=${prevKey}`} className={secondaryLinkClassName()}>
              Previous
            </Link>
            <Link href={`/schedule?from=${nextKey}`} className={secondaryLinkClassName()}>
              Next
            </Link>
          </div>
        }
      />
      <div className="mb-6">
        <SupervisorCard supervisor={profile.supervisor} isAgent={profile.isAgent} compact />
      </div>
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <StatCard label="Work shifts" value={workCount} hint={`${startKey} → ${calendarDateKey(end)}`} />
        <StatCard label="Leave days" value={leaveCount} />
        <StatCard label="RDOs" value={rdoCount} />
      </div>
      <Panel className="mb-6">
        <DataTable
          headers={["Date", "Type", "Bucket", "Start", "End"]}
          rows={shifts.map((shift) => [
            calendarDateKey(shift.date),
            <Badge
              key={shift.id}
              tone={
                shift.shiftType === "LEAVE"
                  ? "accent"
                  : shift.shiftType === "WORK"
                    ? "good"
                    : "neutral"
              }
            >
              {shift.shiftType}
            </Badge>,
            shift.bucket,
            formatShiftClock(shift.shiftStart),
            formatShiftClock(shift.shiftEnd),
          ])}
        />
      </Panel>
    </>
  );
}
