import Link from "next/link";
import { requirePermission } from "@/lib/auth/guard";
import { prisma } from "@/lib/db/prisma";
import { listAccessibleTeams } from "@/lib/scope";
import { calendarDateKey, formatInSiteZone, DEFAULT_TIMEZONE } from "@/lib/time/timezone";
import {
  Badge,
  ClientFilterForm,
  DataTable,
  PageHeader,
  Panel,
  PrimaryButton,
  TextInput,
  TextSelect,
  secondaryLinkClassName,
} from "@/components/ui";

export default async function TeamSchedulesPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; teamId?: string }>;
}) {
  const actor = await requirePermission("schedule:read:team");
  const params = await searchParams;
  const fromKey = params.from && /^\d{4}-\d{2}-\d{2}$/.test(params.from) ? params.from : "2026-12-01";
  const [y, m, d] = fromKey.split("-").map(Number);
  const start = new Date(Date.UTC(y, m - 1, d));
  const end = new Date(Date.UTC(y, m - 1, d + 6));
  const nextKey = calendarDateKey(new Date(Date.UTC(y, m - 1, d + 7)));
  const prevKey = calendarDateKey(new Date(Date.UTC(y, m - 1, d - 7)));

  const teams = await listAccessibleTeams(actor.id, actor.role, actor.siteId);
  const teamId = params.teamId && teams.some((team) => team.id === params.teamId) ? params.teamId : teams[0]?.id;

  const shifts = teamId
    ? await prisma.shiftAssignment.findMany({
        where: {
          teamId,
          voidedAt: null,
          date: { gte: start, lte: end },
        },
        include: { user: { select: { name: true, employeeId: true } } },
        orderBy: [{ date: "asc" }, { user: { employeeId: "asc" } }],
      })
    : [];

  return (
    <>
      <PageHeader
        title="Team schedules"
        description="Seven-day view of shifts, RDOs, and leave."
        actions={
          <div className="flex flex-wrap gap-2">
            <Link href="/console/edit-schedule" className={secondaryLinkClassName()}>
              Edit one agent
            </Link>
            <Link
              href={`/console/team-schedules?from=${prevKey}${teamId ? `&teamId=${teamId}` : ""}`}
              className={secondaryLinkClassName()}
            >
              Previous
            </Link>
            <Link
              href={`/console/team-schedules?from=${nextKey}${teamId ? `&teamId=${teamId}` : ""}`}
              className={secondaryLinkClassName()}
            >
              Next
            </Link>
          </div>
        }
      />
      <Panel className="mb-6">
        <ClientFilterForm className="flex flex-wrap gap-3">
          <TextInput name="from" type="date" defaultValue={fromKey} />
          <TextSelect name="teamId" defaultValue={teamId ?? ""}>
            {teams.map((team) => (
              <option key={team.id} value={team.id}>
                {team.code}
              </option>
            ))}
          </TextSelect>
          <PrimaryButton type="submit" pendingLabel="Loading…">
            Load week
          </PrimaryButton>
        </ClientFilterForm>
      </Panel>
      <Panel>
        <DataTable
          headers={["Date", "Agent", "Type", "Bucket", "Start", "End"]}
          rows={shifts.map((shift) => [
            calendarDateKey(shift.date),
            <div key={`${shift.id}-agent`}>
              <div className="font-medium">{shift.user.name}</div>
              <div className="font-mono text-xs text-muted">{shift.user.employeeId}</div>
            </div>,
            <Badge key={`${shift.id}-type`} tone={shift.shiftType === "LEAVE" ? "accent" : "neutral"}>
              {shift.shiftType}
            </Badge>,
            shift.bucket,
            shift.shiftStart ? formatInSiteZone(shift.shiftStart, DEFAULT_TIMEZONE, "HH:mm") : "—",
            shift.shiftEnd ? formatInSiteZone(shift.shiftEnd, DEFAULT_TIMEZONE, "HH:mm") : "—",
          ])}
        />
        <p className="mt-3 text-sm text-muted">
          {fromKey} → {calendarDateKey(end)} · {shifts.length} assignments
        </p>
      </Panel>
    </>
  );
}
