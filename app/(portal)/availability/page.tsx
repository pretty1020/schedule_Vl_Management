import { SupervisorCard } from "@/components/supervisor-card";
import { requireUser } from "@/lib/auth/guard";
import { prisma } from "@/lib/db/prisma";
import { allocationRemaining, heatTone } from "@/lib/availability";
import { loadUserProfile } from "@/lib/profile/supervisor";
import { calendarDateKey } from "@/lib/time/timezone";
import { VlApplyForm, type VlDayOption } from "@/components/vl-apply-form";
import { Badge, Flash, PageHeader, Panel } from "@/components/ui";

export default async function AvailabilityPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; message?: string }>;
}) {
  const user = await requireUser();
  const params = await searchParams;
  const [dbUser, profile] = await Promise.all([
    prisma.user.findUniqueOrThrow({
      where: { id: user.id },
      select: {
        lobId: true,
        siteId: true,
        role: true,
        supervisor: { select: { name: true } },
      },
    }),
    loadUserProfile(user.id),
  ]);
  if (!dbUser.lobId) {
    return <PageHeader title="VL availability" description="Your account is not assigned to a LOB." />;
  }
  const isAgent = dbUser.role === "AGENT";

  const leaveType = await prisma.leaveType.findFirst({
    where: { siteId: user.siteId, code: "VL", active: true },
  });
  const policy = leaveType
    ? await prisma.leavePolicy.findFirst({
        where: { siteId: user.siteId, leaveTypeId: leaveType.id, active: true },
      })
    : null;

  const start = new Date(Date.UTC(2026, 11, 1));
  const end = new Date(Date.UTC(2026, 11, 30));
  const [allocations, shifts, blackouts, conflicts] = await Promise.all([
    leaveType
      ? prisma.dailyVLAllocation.findMany({
          where: { lobId: dbUser.lobId, leaveTypeId: leaveType.id, date: { gte: start, lte: end } },
          orderBy: { date: "asc" },
        })
      : Promise.resolve([]),
    prisma.shiftAssignment.findMany({
      where: {
        userId: user.id,
        voidedAt: null,
        date: { gte: start, lte: end },
      },
    }),
    prisma.blackoutDate.findMany({
      where: {
        siteId: user.siteId,
        deletedAt: null,
        date: { gte: start, lte: end },
        OR: [{ lobId: null }, { lobId: dbUser.lobId }],
      },
    }),
    prisma.leaveRequestDate.findMany({
      where: {
        userId: user.id,
        date: { gte: start, lte: end },
        status: { in: ["PENDING", "APPROVED", "WAITLISTED"] },
      },
      select: { date: true },
    }),
  ]);

  const shiftByDate = new Map(shifts.map((shift) => [calendarDateKey(shift.date), shift]));
  const blackoutSet = new Set(blackouts.map((row) => calendarDateKey(row.date)));
  const conflictSet = new Set(conflicts.map((row) => calendarDateKey(row.date)));
  const allocationByDate = new Map(allocations.map((row) => [calendarDateKey(row.date), row]));

  const days: VlDayOption[] = [];
  for (let day = 1; day <= 31; day += 1) {
    const date = new Date(Date.UTC(2026, 11, day));
    if (date.getUTCMonth() !== 11) break;
    const dateKey = calendarDateKey(date);
    const shift = shiftByDate.get(dateKey);
    const allocation = allocationByDate.get(dateKey);

    if (!shift) continue;

    if (shift.shiftType === "RDO") {
      days.push({
        dateKey,
        label: "Rest day",
        remaining: 0,
        tone: "rdo",
        selectable: false,
        blockedReason: "Rest day (RDO) — VL cannot be requested.",
      });
      continue;
    }

    if (shift.shiftType !== "WORK" || shift.bucket === "NONE") continue;
    if (!allocation) continue;

    const remaining = allocationRemaining(allocation, shift.bucket);
    if (conflictSet.has(dateKey)) {
      days.push({
        dateKey,
        label: "Already requested",
        remaining,
        tone: "conflict",
        selectable: false,
        blockedReason: "You already have a pending, approved, or waitlisted request on this date.",
      });
      continue;
    }

    const tone = heatTone({
      remaining,
      waitlistEnabled: policy?.waitlistEnabled ?? true,
      blackout: blackoutSet.has(dateKey),
    });
    const selectable = tone === "available" || tone === "limited" || tone === "waitlist";
    days.push({
      dateKey,
      label: tone,
      remaining,
      tone,
      selectable,
      blockedReason: selectable
        ? undefined
        : tone === "blackout"
          ? "Blackout date — VL cannot be requested."
          : "No vacation slots left for this day.",
    });
  }

  return (
    <>
      <PageHeader
        eyebrow="Workspace"
        title="VL availability"
        description={
          isAgent
            ? "Pick days on the leave calendar from your published work schedule. Rest days and duplicates are blocked."
            : "Staff leave uses date fields. Your request routes to your immediate supervisor first."
        }
      />
      <Flash
        message={
          params.message
            ? params.status === "error"
              ? `Error: ${params.message}`
              : params.message
            : null
        }
      />
      <div className="mb-4">
        <SupervisorCard supervisor={profile.supervisor} isAgent={isAgent} compact />
      </div>
      {isAgent ? (
        <Panel className="mb-4">
          <div className="flex flex-wrap gap-2 text-xs">
            <Badge tone="good">Available</Badge>
            <Badge tone="warn">Limited</Badge>
            <Badge tone="bad">Full / Conflict</Badge>
            <Badge tone="accent">Waitlist</Badge>
            <Badge tone="neutral">RDO / Blackout</Badge>
          </div>
        </Panel>
      ) : null}
      <VlApplyForm
        days={days}
        minDate="2026-12-01"
        maxDate="2026-12-31"
        mode={isAgent ? "agent" : "staff"}
        supervisorName={dbUser.supervisor?.name ?? null}
      />
    </>
  );
}
