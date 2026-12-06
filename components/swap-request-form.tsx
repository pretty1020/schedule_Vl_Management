"use client";

import { useMemo, useState } from "react";
import { requestSwapAction } from "@/app/actions/swaps";
import { Field, PrimaryButton, TextInput, TextSelect } from "@/components/ui";
import type { SwapTeamScope } from "@/lib/settings/swap";

export type SwapShiftOption = {
  id: string;
  label: string;
  userId: string;
};

export function SwapRequestForm({
  myShifts,
  teammates,
  counterpartShifts,
  teamScope,
}: {
  myShifts: SwapShiftOption[];
  teammates: { id: string; label: string }[];
  counterpartShifts: SwapShiftOption[];
  teamScope: SwapTeamScope;
}) {
  const [counterpartId, setCounterpartId] = useState(teammates[0]?.id ?? "");
  const filtered = useMemo(
    () => counterpartShifts.filter((shift) => shift.userId === counterpartId),
    [counterpartId, counterpartShifts],
  );

  return (
    <form action={requestSwapAction} className="mt-4 space-y-3">
      <Field label="My assignment">
        <TextSelect name="requesterAssignmentId" required defaultValue={myShifts[0]?.id}>
          {myShifts.map((shift) => (
            <option key={shift.id} value={shift.id}>
              {shift.label}
            </option>
          ))}
        </TextSelect>
      </Field>
      <Field label="Teammate">
        <TextSelect
          name="counterpartId"
          required
          value={counterpartId}
          onChange={(event) => setCounterpartId(event.target.value)}
        >
          {teammates.map((mate) => (
            <option key={mate.id} value={mate.id}>
              {mate.label}
            </option>
          ))}
        </TextSelect>
      </Field>
      <Field
        label="Their assignment"
        hint={
          teamScope === "SAME_TEAM"
            ? "Only the same team is allowed on this site."
            : "Any team in your LOB is allowed. Counterpart must accept before Operations approves."
        }
      >
        <TextSelect
          key={counterpartId}
          name="counterpartAssignmentId"
          required
          defaultValue={filtered[0]?.id}
        >
          {filtered.length === 0 ? (
            <option value="">No shifts available</option>
          ) : (
            filtered.map((shift) => (
              <option key={shift.id} value={shift.id}>
                {shift.label}
              </option>
            ))
          )}
        </TextSelect>
      </Field>
      <Field label="Kind">
        <TextSelect name="kind" defaultValue="SHIFT">
          <option value="SHIFT">SHIFT</option>
          <option value="RDO">RDO</option>
        </TextSelect>
      </Field>
      <Field label="Reason">
        <TextInput name="reason" placeholder="Optional note" />
      </Field>
      <PrimaryButton type="submit" disabled={!filtered.length} pendingLabel="Submitting…">
        Submit swap
      </PrimaryButton>
    </form>
  );
}
