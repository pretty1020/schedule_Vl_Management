import Link from "next/link";
import { requirePermission } from "@/lib/auth/guard";
import { listAccessibleLobs } from "@/lib/scope";
import { summarizeActiveOuWeek } from "@/lib/staffing/ou-summary";
import { calendarDateKey } from "@/lib/time/timezone";
import { StaffingWeekPanel } from "@/components/staffing-week-panel";
import {
  ClientFilterForm,
  EmptyState,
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
  const next = new Date(Date.UTC(monday.getUTCFullYear(), monday.getUTCMonth(), monday.getUTCDate() + weeks * 7));
  return calendarDateKey(next);
}

export default async function StaffingPage({
  searchParams,
}: {
  searchParams: Promise<{ week?: string; lobId?: string; day?: string }>;
}) {
  const actor = await requirePermission("schedule:read:team");
  const params = await searchParams;
  const lobs = await listAccessibleLobs(actor.id, actor.role, actor.siteId);
  const lobId =
    params.lobId && lobs.some((lob) => lob.id === params.lobId) ? params.lobId : lobs[0]?.id;

  // Demo data starts 2026-12-01; default to that week's Monday so the filter matches uploads.
  const weekInput =
    params.week && /^\d{4}-\d{2}-\d{2}$/.test(params.week) ? params.week : "2026-12-01";
  const weekStart = mondayOf(weekInput);
  const weekStartKey = calendarDateKey(weekStart);
  const prevWeek = shiftWeek(weekStart, -1);
  const nextWeek = shiftWeek(weekStart, 1);
  const dayParam =
    params.day && (/^\d{4}-\d{2}-\d{2}$/.test(params.day) || params.day === "ALL")
      ? params.day
      : "ALL";

  const week = lobId
    ? await summarizeActiveOuWeek({
        siteId: actor.siteId,
        lobId,
        weekStart,
      })
    : null;

  const lobCode = lobs.find((lob) => lob.id === lobId)?.code ?? "LOB";
  const daysWithData = week?.days.filter((day) => day.intervals.length > 0).length ?? 0;

  return (
    <>
      <PageHeader
        title="Weekly staffing"
        description="Active over/under for the week you pick — required from OU upload, scheduled from live shifts."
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
            <TextSelect key={`lob-${lobId ?? ""}`} className="mt-1.5" name="lobId" defaultValue={lobId ?? ""}>
              {lobs.map((lob) => (
                <option key={lob.id} value={lob.id}>
                  {lob.code}
                </option>
              ))}
            </TextSelect>
          </label>
          <input type="hidden" name="day" value={dayParam === "ALL" ? "" : dayParam} />
          <PrimaryButton type="submit" pendingLabel="Loading…">
            Show week
          </PrimaryButton>
          <div className="flex flex-wrap gap-2">
            <Link
              href={`/console/staffing?week=${prevWeek}&lobId=${lobId ?? ""}`}
              className={secondaryLinkClassName("!py-2.5")}
            >
              Previous week
            </Link>
            <Link
              href={`/console/staffing?week=${nextWeek}&lobId=${lobId ?? ""}`}
              className={secondaryLinkClassName("!py-2.5")}
            >
              Next week
            </Link>
          </div>
        </ClientFilterForm>
        <p className="mt-3 text-xs text-muted">
          Showing Monday–Sunday for <span className="font-semibold text-navy">{weekStartKey}</span>
          {week ? ` · ${daysWithData} day(s) with uploaded OU` : null}.
        </p>
      </Panel>

      {!lobId || !week ? (
        <EmptyState title="No LOB in scope" body="Ask an admin to assign you a LOB." />
      ) : (
        <Panel>
          <StaffingWeekPanel
            key={`${week.weekStart}-${lobId}-${dayParam}`}
            week={week}
            lobCode={lobCode}
            initialDay={dayParam}
          />
        </Panel>
      )}
    </>
  );
}
