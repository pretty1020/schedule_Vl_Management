"use client";

import { useMemo, useState } from "react";
import type { OuWeekActive } from "@/lib/staffing/ou-summary";
import {
  dayLabelFromKey,
  intervalLabel,
  OuStaffingTable,
  type OuStaffingRow,
} from "@/components/ou-staffing-table";

function tone(variance: number) {
  if (variance > 0) return "text-emerald-700";
  if (variance < 0) return "text-rose-700";
  return "text-muted";
}

export function StaffingWeekPanel({
  week,
  lobCode,
  initialDay = "ALL",
}: {
  week: OuWeekActive;
  lobCode: string;
  initialDay?: string;
}) {
  const daysWithData = useMemo(
    () => week.days.filter((day) => day.intervals.length > 0),
    [week.days],
  );
  const [dayFilter, setDayFilter] = useState(() => {
    if (initialDay !== "ALL" && daysWithData.some((d) => d.date === initialDay)) return initialDay;
    return "ALL";
  });

  const visibleDays = useMemo(() => {
    if (dayFilter === "ALL") return daysWithData;
    return daysWithData.filter((day) => day.date === dayFilter);
  }, [dayFilter, daysWithData]);

  const weekRequired = visibleDays.reduce((sum, day) => sum + day.totalRequired, 0);
  const weekScheduled = visibleDays.reduce((sum, day) => sum + day.totalScheduled, 0);
  const weekVariance = visibleDays.reduce((sum, day) => sum + day.totalVariance, 0);

  const rows: OuStaffingRow[] = visibleDays.flatMap((day) =>
    day.intervals.map((row) => ({
      dayKey: day.date,
      dayLabel: dayLabelFromKey(day.date),
      intervalLabel: intervalLabel(row.startMinute, row.endMinute),
      required: row.required,
      scheduled: row.scheduled,
      variance: row.variance,
      bucket: row.bucket,
    })),
  );

  const emptyDays = week.days.length - daysWithData.length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-navy">
            {lobCode} · {week.weekStart} → {week.weekEnd}
          </h2>
          <p className="mt-1 text-sm text-muted">
            Required from the active OU upload · Scheduled from live WORK shifts (updates after
            uploads, manual edits, leave, and schedule changes).
          </p>
        </div>
        {emptyDays > 0 ? (
          <p className="rounded-full border border-line bg-background px-3 py-1 text-xs font-medium text-muted">
            {emptyDays} day{emptyDays === 1 ? "" : "s"} in this week have no OU upload
          </p>
        ) : null}
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="Required" value={weekRequired.toFixed(1)} />
        <Stat label="Scheduled" value={weekScheduled.toFixed(1)} />
        <Stat
          label="Variance"
          value={`${weekVariance > 0 ? "+" : ""}${weekVariance.toFixed(1)}`}
          className={tone(weekVariance)}
        />
      </div>

      <div className="flex flex-wrap gap-2">
        <DayChip
          active={dayFilter === "ALL"}
          onClick={() => setDayFilter("ALL")}
          label="All days"
          hint={`${daysWithData.length} with data`}
        />
        {week.days.map((day) => {
          const hasData = day.intervals.length > 0;
          return (
            <DayChip
              key={day.date}
              active={dayFilter === day.date}
              disabled={!hasData}
              onClick={() => hasData && setDayFilter(day.date)}
              label={dayLabelFromKey(day.date)}
              hint={hasData ? `${day.intervals.length} intervals` : "No upload"}
            />
          );
        })}
      </div>

      <OuStaffingTable
        rows={rows}
        groupByDay={dayFilter === "ALL"}
        empty="No over/under rows for this week and LOB. Upload staffing or pick another week."
      />
    </div>
  );
}

function Stat({
  label,
  value,
  className = "text-navy",
}: {
  label: string;
  value: string;
  className?: string;
}) {
  return (
    <div className="rounded-2xl border border-line bg-[linear-gradient(180deg,color-mix(in_srgb,var(--navy)_3%,white),white)] p-4 shadow-[var(--shadow-sm)]">
      <p className="text-[0.68rem] font-semibold tracking-[0.12em] text-muted uppercase">{label}</p>
      <p className={`mt-1 text-2xl font-bold tabular-nums ${className}`}>{value}</p>
    </div>
  );
}

function DayChip({
  label,
  hint,
  active,
  disabled,
  onClick,
}: {
  label: string;
  hint: string;
  active: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`rounded-xl border px-3 py-2 text-left transition ${
        active
          ? "border-sky bg-[color-mix(in_srgb,var(--sky)_12%,white)] text-navy shadow-[var(--shadow-sm)]"
          : disabled
            ? "cursor-not-allowed border-line/60 bg-background/50 text-muted/70"
            : "border-line bg-card text-navy hover:border-sky/50"
      }`}
    >
      <span className="block text-xs font-semibold">{label}</span>
      <span className="mt-0.5 block text-[0.65rem] text-muted">{hint}</span>
    </button>
  );
}
