import Link from "next/link";
import { redirect } from "next/navigation";
import { DashboardPanels } from "@/components/dashboard-panels";
import { requirePermission } from "@/lib/auth/guard";
import { canAccessDashboard, homePath } from "@/lib/auth/permissions";
import { loadDashboardSnapshot } from "@/lib/analytics/dashboard";
import { listAccessibleLobs } from "@/lib/scope";
import { calendarDateKey } from "@/lib/time/timezone";
import {
  ClientFilterForm,
  PageHeader,
  Panel,
  PrimaryButton,
  secondaryLinkClassName,
  TextInput,
  TextSelect,
} from "@/components/ui";

function mondayOf(dateKey: string): Date {
  const [y, m, d] = dateKey.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  const day = date.getUTCDay();
  const offset = day === 0 ? -6 : 1 - day;
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + offset));
}

function shiftWeek(monday: Date, weeks: number): string {
  const next = new Date(
    Date.UTC(monday.getUTCFullYear(), monday.getUTCMonth(), monday.getUTCDate() + weeks * 7),
  );
  return calendarDateKey(next);
}

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ week?: string; lobId?: string }>;
}) {
  const actor = await requirePermission("dashboard:read");
  if (!canAccessDashboard(actor.role)) {
    redirect(homePath(actor.role));
  }

  const params = await searchParams;
  const lobs = await listAccessibleLobs(actor.id, actor.role, actor.siteId);
  const lobId =
    params.lobId && lobs.some((lob) => lob.id === params.lobId) ? params.lobId : "";
  const lobIds = lobId ? [lobId] : lobs.map((lob) => lob.id);

  const weekInput =
    params.week && /^\d{4}-\d{2}-\d{2}$/.test(params.week)
      ? params.week
      : calendarDateKey(new Date());
  const weekStart = mondayOf(weekInput);
  const weekStartKey = calendarDateKey(weekStart);
  const prevWeek = shiftWeek(weekStart, -1);
  const nextWeek = shiftWeek(weekStart, 1);

  const data = await loadDashboardSnapshot({
    siteId: actor.siteId,
    lobIds,
    weekInput: weekStartKey,
  });

  return (
    <>
      <PageHeader
        title="Operations dashboard"
        description="View-only weekly analysis of leave decisions, headcount impact, overrides, and schedule changes."
      />

      <Panel className="mb-6">
        <ClientFilterForm className="flex flex-wrap items-end gap-3">
          <label className="text-sm">
            <span className="font-semibold text-navy">Week of</span>
            <TextInput
              key={`week-${weekStartKey}`}
              className="mt-1.5"
              name="week"
              type="date"
              defaultValue={weekStartKey}
            />
          </label>
          <label className="text-sm">
            <span className="font-semibold text-navy">LOB</span>
            <TextSelect key={`lob-${lobId}`} className="mt-1.5" name="lobId" defaultValue={lobId}>
              <option value="">All my LOBs</option>
              {lobs.map((lob) => (
                <option key={lob.id} value={lob.id}>
                  {lob.code}
                </option>
              ))}
            </TextSelect>
          </label>
          <PrimaryButton type="submit" pendingLabel="Loading…">
            Show week
          </PrimaryButton>
          <div className="flex flex-wrap gap-2">
            <Link
              href={`/console/dashboard?week=${prevWeek}&lobId=${lobId}`}
              className={secondaryLinkClassName("!py-2.5")}
            >
              Previous week
            </Link>
            <Link
              href={`/console/dashboard?week=${nextWeek}&lobId=${lobId}`}
              className={secondaryLinkClassName("!py-2.5")}
            >
              Next week
            </Link>
          </div>
        </ClientFilterForm>
        <p className="mt-3 text-xs text-muted">
          Week <span className="font-semibold text-navy">{data.weekStart}</span> →{" "}
          <span className="font-semibold text-navy">{data.weekEnd}</span>
          {lobId
            ? ` · ${lobs.find((lob) => lob.id === lobId)?.code}`
            : ` · ${lobs.length} LOB${lobs.length === 1 ? "" : "s"} in scope`}
          . Read-only for Scheduling, WFM, Managers, and Director+.
        </p>
      </Panel>

      <DashboardPanels data={data} />
    </>
  );
}
