import { requirePermission } from "@/lib/auth/guard";
import { prisma } from "@/lib/db/prisma";
import { listAccessibleTeams } from "@/lib/scope";
import { calendarDateKey } from "@/lib/time/timezone";
import {
  Badge,
  ClientFilterForm,
  DataTable,
  PageHeader,
  Panel,
  PrimaryButton,
  TextInput,
  TextSelect,
} from "@/components/ui";

export default async function CoveragePage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string; teamId?: string }>;
}) {
  const actor = await requirePermission("schedule:read:team");
  const params = await searchParams;
  const dateKey = params.date && /^\d{4}-\d{2}-\d{2}$/.test(params.date) ? params.date : "2026-12-10";
  const [y, m, d] = dateKey.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  const teams = await listAccessibleTeams(actor.id, actor.role, actor.siteId);
  const teamId = params.teamId && teams.some((team) => team.id === params.teamId) ? params.teamId : teams[0]?.id;

  const shifts = teamId
    ? await prisma.shiftAssignment.findMany({
        where: { teamId, date, voidedAt: null },
        include: { user: { select: { name: true, employeeId: true, isTeamLead: true } } },
        orderBy: [{ bucket: "asc" }, { user: { employeeId: "asc" } }],
      })
    : [];

  return (
    <>
      <PageHeader
        eyebrow="Scheduler and ops"
        title="Team coverage"
        description="Who is working, on RDO, or on leave for a selected team and date."
      />
      <Panel className="mb-6">
        <ClientFilterForm className="flex flex-wrap gap-3">
          <TextInput name="date" type="date" defaultValue={dateKey} />
          <TextSelect name="teamId" defaultValue={teamId ?? ""}>
            {teams.map((team) => (
              <option key={team.id} value={team.id}>
                {team.code}
              </option>
            ))}
          </TextSelect>
          <PrimaryButton type="submit" pendingLabel="Loading…">
            Load
          </PrimaryButton>
        </ClientFilterForm>
      </Panel>
      <Panel>
        <DataTable
          headers={["Agent", "Type", "Bucket", "Lead"]}
          rows={shifts.map((shift) => [
            <div key={shift.id}>
              <div className="font-medium">{shift.user.name}</div>
              <div className="font-mono text-xs text-muted">{shift.user.employeeId}</div>
            </div>,
            <Badge key={`${shift.id}-type`} tone={shift.shiftType === "LEAVE" ? "accent" : "neutral"}>
              {shift.shiftType}
            </Badge>,
            shift.bucket,
            shift.user.isTeamLead ? "Yes" : "—",
          ])}
        />
        <p className="mt-3 text-sm text-muted">{calendarDateKey(date)} · {shifts.length} assignments</p>
      </Panel>
    </>
  );
}
