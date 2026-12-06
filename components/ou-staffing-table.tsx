import type { ReactNode } from "react";

export type OuStaffingRow = {
  dayKey?: string;
  dayLabel: string;
  intervalLabel: string;
  required: number;
  scheduled: number;
  variance: number;
  bucket?: string;
};

function staffingPct(required: number, scheduled: number) {
  if (required <= 0) return scheduled > 0 ? 100 : 0;
  return (scheduled / required) * 100;
}

function statusOf(variance: number) {
  if (variance < 0) return "Under" as const;
  if (variance > 0) return "Over" as const;
  return "Even" as const;
}

function VarianceCell({ value }: { value: number }) {
  const status = statusOf(value);
  const cls =
    status === "Under"
      ? "bg-rose-50 text-rose-800 ring-1 ring-inset ring-rose-200"
      : status === "Over"
        ? "bg-emerald-50 text-emerald-800 ring-1 ring-inset ring-emerald-200"
        : "bg-slate-50 text-slate-700 ring-1 ring-inset ring-slate-200";
  return (
    <span
      className={`inline-flex min-w-[4.25rem] justify-end rounded-lg px-2 py-1 text-right text-xs font-semibold tabular-nums ${cls}`}
    >
      {value > 0 ? "+" : ""}
      {value.toFixed(1)}
    </span>
  );
}

function StatusPill({ status }: { status: "Under" | "Over" | "Even" }) {
  const cls =
    status === "Under"
      ? "bg-rose-50 text-rose-800 ring-1 ring-inset ring-rose-200"
      : status === "Over"
        ? "bg-emerald-50 text-emerald-800 ring-1 ring-inset ring-emerald-200"
        : "bg-slate-50 text-slate-700 ring-1 ring-inset ring-slate-200";
  return (
    <span className={`inline-flex rounded-lg px-2.5 py-0.5 text-xs font-semibold ${cls}`}>{status}</span>
  );
}

export function OuStaffingTable({
  rows,
  empty = "No over/under rows for this selection.",
  groupByDay = false,
}: {
  rows: OuStaffingRow[];
  empty?: string;
  groupByDay?: boolean;
}) {
  if (rows.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-line bg-card/70 px-4 py-12 text-center">
        <p className="text-sm font-medium text-muted">{empty}</p>
      </div>
    );
  }

  let lastDay = "";

  return (
    <div className="overflow-auto rounded-2xl border border-line bg-card shadow-[var(--shadow-sm)]">
      <table className="min-w-full border-collapse text-left text-sm">
        <thead className="sticky top-0 z-10 bg-navy text-white">
          <tr>
            {["Day", "Interval", "Bucket", "Required", "Scheduled", "Variance", "Staffing %", "Status"].map(
              (header) => (
                <th
                  key={header}
                  className="whitespace-nowrap px-3 py-2.5 text-[0.68rem] font-semibold tracking-[0.08em] uppercase first:sticky first:left-0 first:z-[11] first:bg-navy"
                >
                  {header}
                </th>
              ),
            )}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => {
            const pct = staffingPct(row.required, row.scheduled);
            const status = statusOf(row.variance);
            const dayBreak = groupByDay && row.dayLabel !== lastDay;
            if (dayBreak) lastDay = row.dayLabel;
            const zebra = index % 2 === 0 ? "bg-card" : "bg-[color-mix(in_srgb,var(--navy)_2.5%,white)]";
            return (
              <tr
                key={`${row.dayLabel}-${row.intervalLabel}-${index}`}
                className={`${zebra} border-t border-line/60 transition hover:bg-[color-mix(in_srgb,var(--sky)_7%,white)] ${
                  dayBreak ? "border-t-2 border-t-[color-mix(in_srgb,var(--navy)_18%,white)]" : ""
                }`}
              >
                <td className="sticky left-0 z-[1] whitespace-nowrap bg-inherit px-3 py-2 font-medium text-navy">
                  {row.dayLabel}
                </td>
                <td className="whitespace-nowrap px-3 py-2 tabular-nums text-navy">{row.intervalLabel}</td>
                <td className="whitespace-nowrap px-3 py-2 text-xs font-semibold tracking-wide text-muted uppercase">
                  {row.bucket ?? "—"}
                </td>
                <td className="px-3 py-2 text-right tabular-nums text-navy">{row.required.toFixed(1)}</td>
                <td className="px-3 py-2 text-right tabular-nums text-navy">{row.scheduled.toFixed(1)}</td>
                <td className="px-3 py-2 text-right">
                  <VarianceCell value={row.variance} />
                </td>
                <td className="px-3 py-2 text-right tabular-nums text-muted">{pct.toFixed(1)}%</td>
                <td className="px-3 py-2">
                  <StatusPill status={status} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function dayLabelFromKey(dateKey: string) {
  const [y, m, d] = dateKey.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

export function intervalLabel(startMinute: number, endMinute: number) {
  const fmt = (m: number) =>
    `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  return `${fmt(startMinute)}–${fmt(endMinute)}`;
}

export function CompareStaffingTable({
  rows,
}: {
  rows: Array<{
    dayLabel: string;
    intervalLabel: string;
    beforeVariance: number;
    afterVariance: number;
    delta: number;
  }>;
}) {
  if (rows.length === 0) {
    return <p className="py-6 text-center text-sm text-muted">No intervals to compare.</p>;
  }
  return (
    <div className="overflow-auto rounded-2xl border border-line bg-card shadow-[var(--shadow-sm)]">
      <table className="min-w-full border-collapse text-left text-sm">
        <thead className="sticky top-0 z-10 bg-navy text-white">
          <tr>
            {["Day", "Interval", "Before var", "After var", "Change", "Status"].map((header) => (
              <th
                key={header}
                className="whitespace-nowrap px-3 py-2.5 text-[0.68rem] font-semibold tracking-[0.08em] uppercase"
              >
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => {
            const status = statusOf(row.afterVariance);
            const zebra = index % 2 === 0 ? "bg-card" : "bg-[color-mix(in_srgb,var(--navy)_2.5%,white)]";
            return (
              <tr
                key={`${row.dayLabel}-${row.intervalLabel}-${index}`}
                className={`${zebra} border-t border-line/70 transition hover:bg-[color-mix(in_srgb,var(--sky)_7%,white)]`}
              >
                <td className="whitespace-nowrap px-3 py-2 font-medium text-navy">{row.dayLabel}</td>
                <td className="whitespace-nowrap px-3 py-2 tabular-nums">{row.intervalLabel}</td>
                <td className="px-3 py-2 text-right">
                  <VarianceCell value={row.beforeVariance} />
                </td>
                <td className="px-3 py-2 text-right">
                  <VarianceCell value={row.afterVariance} />
                </td>
                <td className="px-3 py-2 text-right">
                  <VarianceCell value={row.delta} />
                </td>
                <td className="px-3 py-2">
                  <StatusPill status={status} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function cell(node: ReactNode) {
  return node;
}
