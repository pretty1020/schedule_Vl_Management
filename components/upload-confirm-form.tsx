"use client";

import { useState, type ReactNode } from "react";
import { PrimaryButton } from "@/components/buttons";

export function UploadConfirmForm({
  action,
  children,
  confirmLabel,
  submitLabel,
}: {
  action: (formData: FormData) => void | Promise<void>;
  children: ReactNode;
  confirmLabel: string;
  submitLabel: string;
}) {
  const [confirmed, setConfirmed] = useState(false);

  return (
    <form action={action} className="mt-4 space-y-3">
      {children}
      <label className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-3 py-3 text-sm text-amber-950">
        <input
          type="checkbox"
          name="confirmReplace"
          value="1"
          required
          checked={confirmed}
          onChange={(event) => setConfirmed(event.target.checked)}
          className="mt-1"
        />
        <span>{confirmLabel}</span>
      </label>
      <PrimaryButton type="submit" pendingLabel="Uploading…" disabled={!confirmed}>
        {submitLabel}
      </PrimaryButton>
    </form>
  );
}
