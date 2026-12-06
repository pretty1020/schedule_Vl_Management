"use client";

import { createContext, useContext, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { usePathname, useRouter } from "next/navigation";
import { useTransition } from "react";

const LocalPendingContext = createContext(false);

export function useButtonPending() {
  const { pending: formPending } = useFormStatus();
  const localPending = useContext(LocalPendingContext);
  return formPending || localPending;
}

function WaitSpinner({ className = "" }: { className?: string }) {
  return (
    <svg
      className={`h-4 w-4 shrink-0 animate-spin ${className}`}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden
    >
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" />
      <path
        className="opacity-90"
        fill="currentColor"
        d="M4 12a8 8 0 018-8V2C5.373 2 2 5.373 2 12h2zm2 5.291A7.962 7.962 0 014 12H2c0 3.042 1.135 5.824 3 7.938l1-1.647z"
      />
    </svg>
  );
}

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  /** Shown while the parent form/action is pending. Defaults to “Please wait…”. */
  pendingLabel?: string;
  /** Force pending UI (e.g. client login). */
  pending?: boolean;
};

function pendingContent(pendingLabel?: string) {
  return (
    <span className="inline-flex items-center justify-center gap-2">
      <WaitSpinner />
      <span>{pendingLabel ?? "Please wait…"}</span>
    </span>
  );
}

export function PrimaryButton({
  pendingLabel,
  pending: pendingProp,
  children,
  disabled,
  className,
  type = "button",
  ...props
}: ButtonProps) {
  const formPending = useButtonPending();
  const showPending = !!pendingProp || (formPending && type === "submit");
  return (
    <button
      {...props}
      type={type}
      disabled={disabled || showPending}
      aria-busy={showPending || undefined}
      className={`inline-flex items-center justify-center rounded-xl bg-navy px-4 py-2.5 text-sm font-semibold text-white shadow-[var(--shadow-sm)] transition hover:bg-[color-mix(in_srgb,var(--navy)_88%,black)] disabled:cursor-wait disabled:opacity-70 ${className ?? ""}`}
    >
      {showPending ? pendingContent(pendingLabel) : children}
    </button>
  );
}

export function SecondaryButton({
  pendingLabel,
  pending: pendingProp,
  children,
  disabled,
  className,
  type = "button",
  ...props
}: ButtonProps) {
  const formPending = useButtonPending();
  const showPending = !!pendingProp || (formPending && type === "submit");
  return (
    <button
      {...props}
      type={type}
      disabled={disabled || showPending}
      aria-busy={showPending || undefined}
      className={`inline-flex items-center justify-center rounded-xl border border-line bg-card px-4 py-2.5 text-sm font-semibold text-navy transition hover:border-sky hover:text-sky disabled:cursor-wait disabled:opacity-70 ${className ?? ""}`}
    >
      {showPending ? pendingContent(pendingLabel) : children}
    </button>
  );
}

/**
 * GET-style filter/load forms: soft-navigate with a pending state so submit buttons show “Please wait…”.
 */
export function ClientFilterForm({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();

  return (
    <LocalPendingContext.Provider value={pending}>
      <form
        className={className}
        onSubmit={(event) => {
          event.preventDefault();
          const formData = new FormData(event.currentTarget);
          const params = new URLSearchParams();
          for (const [key, value] of formData.entries()) {
            const text = String(value).trim();
            if (text) params.set(key, text);
          }
          const query = params.toString();
          startTransition(() => {
            router.push(query ? `${pathname}?${query}` : pathname);
          });
        }}
      >
        {children}
      </form>
    </LocalPendingContext.Provider>
  );
}
