"use client";

import { useMemo, useState } from "react";
import { applyLeaveAction } from "@/app/actions/leave";
import { Field, PrimaryButton, TextInput, TextTextarea } from "@/components/ui";

export type VlDayOption = {
  dateKey: string;
  label: string;
  remaining: number;
  tone: string;
  selectable: boolean;
  blockedReason?: string;
};

const TONE_CLASS: Record<string, string> = {
  available:
    "bg-[color-mix(in_srgb,var(--lime)_22%,white)] text-[color:#2f6a12] border-[color-mix(in_srgb,var(--lime)_40%,white)]",
  limited: "bg-amber-50 text-amber-950 border-amber-200",
  full: "bg-rose-50 text-rose-800 border-rose-200",
  waitlist:
    "bg-[color-mix(in_srgb,var(--sky)_18%,white)] text-navy border-[color-mix(in_srgb,var(--sky)_40%,white)]",
  blackout: "bg-slate-100 text-slate-600 border-slate-300",
  rdo: "bg-slate-100 text-slate-500 border-slate-300",
  conflict: "bg-rose-50/70 text-rose-700 border-rose-200",
};

export function VlApplyForm({
  days,
  minDate,
  maxDate,
  mode,
  supervisorName,
}: {
  days: VlDayOption[];
  minDate: string;
  maxDate: string;
  /** Agents pick from the heat-map calendar only. Staff use date fields. */
  mode: "agent" | "staff";
  supervisorName?: string | null;
}) {
  const byKey = useMemo(() => new Map(days.map((day) => [day.dateKey, day])), [days]);
  const [selected, setSelected] = useState<string[]>([]);
  const [draftDate, setDraftDate] = useState("");
  const [pickerError, setPickerError] = useState<string | null>(null);

  function toggle(dateKey: string) {
    const day = byKey.get(dateKey);
    if (!day?.selectable) {
      setPickerError(day?.blockedReason ?? "That date cannot be requested.");
      return;
    }
    setPickerError(null);
    setSelected((current) =>
      current.includes(dateKey)
        ? current.filter((value) => value !== dateKey)
        : [...current, dateKey].sort(),
    );
  }

  function addStaffDate() {
    if (!draftDate) return;
    if (draftDate < minDate || draftDate > maxDate) {
      setPickerError(`Pick a date between ${minDate} and ${maxDate}.`);
      return;
    }
    const day = byKey.get(draftDate);
    if (day && !day.selectable) {
      setPickerError(day.blockedReason ?? "That date cannot be requested.");
      return;
    }
    setPickerError(null);
    setSelected((current) => (current.includes(draftDate) ? current : [...current, draftDate].sort()));
    setDraftDate("");
  }

  return (
    <div className="space-y-6">
      {mode === "agent" ? (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 md:grid-cols-5">
          {days.map((day) => {
            const active = selected.includes(day.dateKey);
            return (
              <button
                key={day.dateKey}
                type="button"
                onClick={() => toggle(day.dateKey)}
                disabled={!day.selectable}
                title={day.blockedReason ?? day.label}
                className={`rounded-xl border px-3 py-3 text-left transition ${TONE_CLASS[day.tone] ?? TONE_CLASS.available} ${
                  active ? "ring-2 ring-navy ring-offset-2" : ""
                } ${day.selectable ? "hover:brightness-[0.98]" : "cursor-not-allowed opacity-70"}`}
              >
                <div className="text-xs font-medium">{day.dateKey.slice(5)}</div>
                <div className="mt-1 text-lg font-semibold">
                  {day.selectable ? day.remaining : "—"}
                </div>
                <div className="text-[0.65rem] font-semibold tracking-[0.08em] uppercase">
                  {day.tone}
                </div>
              </button>
            );
          })}
        </div>
      ) : null}

      <form action={applyLeaveAction} className="space-y-3 rounded-[var(--radius-panel)] border border-line bg-card p-4 shadow-[var(--shadow-sm)] sm:p-5">
        <h2 className="text-lg font-bold text-navy">Apply VL</h2>
        {mode === "staff" ? (
          <>
            <p className="text-sm text-muted">
              Staff leave uses date fields (not the agent heat-map).{" "}
              {supervisorName
                ? `Your request goes to ${supervisorName} first.`
                : "Assign a supervisor so this can route for approval."}
            </p>
            <Field label="Date" hint="Add each leave day with the date field.">
              <div className="flex flex-wrap items-end gap-2">
                <TextInput
                  type="date"
                  min={minDate}
                  max={maxDate}
                  value={draftDate}
                  onChange={(event) => setDraftDate(event.target.value)}
                />
                <PrimaryButton type="button" onClick={addStaffDate}>
                  Add date
                </PrimaryButton>
              </div>
            </Field>
          </>
        ) : (
          <p className="text-sm text-muted">Select open days on the calendar above. Rest days and blocked dates stay disabled.</p>
        )}
        <div>
          <p className="text-sm font-semibold text-navy">Selected dates</p>
          {selected.length === 0 ? (
            <p className="mt-1 text-sm text-muted">
              {mode === "agent" ? "Tap calendar days to select." : "Add one or more dates."}
            </p>
          ) : (
            <ul className="mt-2 flex flex-wrap gap-2">
              {selected.map((dateKey) => (
                <li key={dateKey}>
                  <button
                    type="button"
                    onClick={() => setSelected((current) => current.filter((value) => value !== dateKey))}
                    className="rounded-full border border-sky/40 bg-[color-mix(in_srgb,var(--sky)_12%,white)] px-3 py-1 text-xs font-semibold text-navy"
                  >
                    {dateKey} ×
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <input type="hidden" name="dates" value={selected.join(",")} />
        <Field label="Reason">
          <TextTextarea name="reason" rows={3} />
        </Field>
        {pickerError ? (
          <p role="alert" className="text-sm font-medium text-danger">
            {pickerError}
          </p>
        ) : null}
        <PrimaryButton type="submit" disabled={selected.length === 0} pendingLabel="Submitting…">
          Submit request
        </PrimaryButton>
      </form>
    </div>
  );
}
