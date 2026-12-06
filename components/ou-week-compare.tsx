import type { OuWeekCompare } from "@/lib/staffing/ou-summary";
import { CompareStaffingTable, dayLabelFromKey, intervalLabel } from "@/components/ou-staffing-table";

function tone(delta: number) {
  if (delta > 0) return "text-emerald-700";
  if (delta < 0) return "text-rose-700";
  return "text-muted";
}

export function OuWeekCompareView({ week }: { week: OuWeekCompare }) {
  const beforeVar = week.days.reduce((sum, day) => sum + day.beforeTotalVariance, 0);
  const afterVar = week.days.reduce((sum, day) => sum + day.afterTotalVariance, 0);

  const rows = week.days.flatMap((day) =>
    day.intervals.map((row) => ({
      dayLabel: dayLabelFromKey(day.date),
      intervalLabel: intervalLabel(row.startMinute, row.endMinute),
      beforeVariance: row.beforeVariance,
      afterVariance: row.afterVariance,
      delta: row.deltaVariance,
    })),
  );

  return (
    <div className="mt-4 space-y-4">
      <div className="grid gap-3 md:grid-cols-2">
        <div className="rounded-2xl border border-line bg-background/80 p-4">
          <p className="text-xs font-semibold tracking-[0.12em] text-sky uppercase">Before</p>
          <p className="mt-2 text-sm text-navy">
            Variance <span className={tone(beforeVar)}>{beforeVar.toFixed(1)}</span>
          </p>
          <p className="mt-1 text-xs text-muted">
            {week.weekStart} → {week.weekEnd}
          </p>
        </div>
        <div className="rounded-2xl border border-line bg-background/80 p-4">
          <p className="text-xs font-semibold tracking-[0.12em] text-sky uppercase">After</p>
          <p className="mt-2 text-sm text-navy">
            Variance <span className={tone(afterVar)}>{afterVar.toFixed(1)}</span>
            <span className={`ml-2 text-xs font-semibold ${tone(afterVar - beforeVar)}`}>
              ({afterVar - beforeVar >= 0 ? "+" : ""}
              {(afterVar - beforeVar).toFixed(1)})
            </span>
          </p>
          <p className="mt-1 text-xs text-muted">If approved</p>
        </div>
      </div>

      <CompareStaffingTable rows={rows} />
    </div>
  );
}
