import type { DashboardSnapshot } from "@/lib/analytics/dashboard";
import { Badge, DataTable, Panel, StatCard } from "@/components/ui";

function dayShort(dateKey: string) {
  const [y, m, d] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

function BarRow({
  label,
  approved,
  rejected,
  max,
}: {
  label: string;
  approved: number;
  rejected: number;
  max: number;
}) {
  const scale = max > 0 ? max : 1;
  const aPct = Math.max((approved / scale) * 100, approved > 0 ? 4 : 0);
  const rPct = Math.max((rejected / scale) * 100, rejected > 0 ? 4 : 0);
  return (
    <div className="grid grid-cols-[7.5rem_1fr_auto] items-center gap-3">
      <p className="text-xs font-semibold text-navy">{label}</p>
      <div className="space-y-1">
        <div className="h-2 overflow-hidden rounded-full bg-[color-mix(in_srgb,var(--navy)_6%,white)]">
          <div
            className="h-full rounded-full bg-emerald-500/90"
            style={{ width: `${aPct}%` }}
            title={`Approved ${approved}`}
          />
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-[color-mix(in_srgb,var(--navy)_6%,white)]">
          <div
            className="h-full rounded-full bg-rose-500/85"
            style={{ width: `${rPct}%` }}
            title={`Rejected ${rejected}`}
          />
        </div>
      </div>
      <p className="min-w-[4.5rem] text-right font-mono text-xs text-muted">
        <span className="text-emerald-700">{approved}</span>
        <span className="mx-1 text-line">/</span>
        <span className="text-rose-700">{rejected}</span>
      </p>
    </div>
  );
}

export function DashboardPanels({ data }: { data: DashboardSnapshot }) {
  const maxDay = Math.max(
    1,
    ...data.leave.perDay.map((day) => Math.max(day.approved, day.rejected)),
  );
  const maxReason = Math.max(1, ...data.leave.reasons.map((row) => row.count), 1);
  const headcountImpact =
    data.activeAgents > 0
      ? `${((data.leave.approvedDays / data.activeAgents) * 100).toFixed(1)}%`
      : "—";

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Production headcount"
          value={data.activeAgents}
          hint="Active agents in scope"
        />
        <StatCard
          label="Approved leave days"
          value={data.leave.approvedDays}
          hint={`${headcountImpact} of headcount · this week`}
        />
        <StatCard
          label="Rejected leave"
          value={data.leave.rejectedRequests}
          hint="Rejected requests touching this week"
        />
        <StatCard
          label="Schedule changes"
          value={data.scheduleChanges.submitted}
          hint={`${data.scheduleChanges.approved} approved · ${data.scheduleChanges.awaiting} open`}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel>
          <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold text-navy">Leave by day</h2>
              <p className="mt-1 text-sm text-muted">Approved vs rejected leave days in the selected week.</p>
            </div>
            <div className="flex gap-3 text-xs font-semibold">
              <span className="inline-flex items-center gap-1.5 text-emerald-700">
                <span className="h-2 w-2 rounded-full bg-emerald-500" /> Approved
              </span>
              <span className="inline-flex items-center gap-1.5 text-rose-700">
                <span className="h-2 w-2 rounded-full bg-rose-500" /> Rejected
              </span>
            </div>
          </div>
          <div className="space-y-3">
            {data.leave.perDay.map((day) => (
              <BarRow
                key={day.dateKey}
                label={dayShort(day.dateKey)}
                approved={day.approved}
                rejected={day.rejected}
                max={maxDay}
              />
            ))}
          </div>
        </Panel>

        <Panel>
          <h2 className="text-lg font-bold text-navy">Leave reasons</h2>
          <p className="mt-1 text-sm text-muted">Top reasons on approved/rejected requests in this week.</p>
          {data.leave.reasons.length === 0 ? (
            <p className="mt-8 text-center text-sm text-muted">No decided leave reasons for this week.</p>
          ) : (
            <ul className="mt-5 space-y-3">
              {data.leave.reasons.map((row) => (
                <li key={row.reason}>
                  <div className="mb-1 flex items-center justify-between gap-3 text-sm">
                    <span className="font-medium text-navy">{row.reason}</span>
                    <span className="font-mono text-xs text-muted">{row.count}</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-[color-mix(in_srgb,var(--navy)_6%,white)]">
                    <div
                      className="h-full rounded-full bg-[color-mix(in_srgb,var(--sky)_75%,var(--navy))]"
                      style={{ width: `${(row.count / maxReason) * 100}%` }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel>
          <h2 className="text-lg font-bold text-navy">Approved leave source</h2>
          <p className="mt-1 text-sm text-muted">
            Slot-based approvals versus overrides (including Director+ cleared).
          </p>
          <div className="mt-5 grid gap-3 sm:grid-cols-3">
            <div className="rounded-2xl border border-line bg-background/70 p-4">
              <p className="text-[0.68rem] font-semibold tracking-[0.12em] text-muted uppercase">From slots</p>
              <p className="mt-1 text-2xl font-bold text-navy">{data.leave.approvedFromSlots}</p>
            </div>
            <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4">
              <p className="text-[0.68rem] font-semibold tracking-[0.12em] text-amber-800 uppercase">Override</p>
              <p className="mt-1 text-2xl font-bold text-amber-950">{data.leave.approvedOverride}</p>
            </div>
            <div className="rounded-2xl border border-sky/30 bg-[color-mix(in_srgb,var(--sky)_10%,white)] p-4">
              <p className="text-[0.68rem] font-semibold tracking-[0.12em] text-sky uppercase">Director+ cleared</p>
              <p className="mt-1 text-2xl font-bold text-navy">{data.leave.approvedDirectorCleared}</p>
            </div>
          </div>
          <p className="mt-4 text-xs text-muted">
            Weekly headcount comparison: {data.leave.approvedDays} approved leave days against{" "}
            {data.activeAgents} active agents ({headcountImpact}).
          </p>
        </Panel>

        <Panel>
          <h2 className="text-lg font-bold text-navy">Schedule change requests</h2>
          <p className="mt-1 text-sm text-muted">Requests created or affecting shifts in this week.</p>
          <div className="mt-5 grid gap-3 sm:grid-cols-3">
            <div className="rounded-2xl border border-line bg-background/70 p-4">
              <p className="text-[0.68rem] font-semibold tracking-[0.12em] text-muted uppercase">Approved</p>
              <p className="mt-1 text-2xl font-bold text-emerald-700">{data.scheduleChanges.approved}</p>
            </div>
            <div className="rounded-2xl border border-line bg-background/70 p-4">
              <p className="text-[0.68rem] font-semibold tracking-[0.12em] text-muted uppercase">Rejected</p>
              <p className="mt-1 text-2xl font-bold text-rose-700">{data.scheduleChanges.rejected}</p>
            </div>
            <div className="rounded-2xl border border-line bg-background/70 p-4">
              <p className="text-[0.68rem] font-semibold tracking-[0.12em] text-muted uppercase">Awaiting</p>
              <p className="mt-1 text-2xl font-bold text-amber-800">{data.scheduleChanges.awaiting}</p>
            </div>
          </div>
          <div className="mt-5">
            {data.scheduleChanges.byStatus.length === 0 ? (
              <p className="text-sm text-muted">No schedule-change activity this week.</p>
            ) : (
              <DataTable
                dense
                headers={["Status", "Count"]}
                rows={data.scheduleChanges.byStatus.map((row) => [
                  <Badge
                    key={row.status}
                    tone={
                      row.status === "APPROVED"
                        ? "good"
                        : row.status === "REJECTED"
                          ? "bad"
                          : "warn"
                    }
                  >
                    {row.status}
                  </Badge>,
                  row.count,
                ])}
              />
            )}
          </div>
        </Panel>
      </div>
    </div>
  );
}
