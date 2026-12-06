import type { ReactNode } from "react";

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="max-w-2xl">
        {eyebrow ? (
          <p className="text-[0.68rem] font-semibold tracking-[0.16em] text-sky uppercase">{eyebrow}</p>
        ) : null}
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-navy sm:text-3xl">{title}</h1>
        {description ? <p className="mt-1.5 text-sm leading-6 text-muted">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </div>
  );
}

export function Panel({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <section
      className={`rounded-[var(--radius-panel)] border border-line bg-card p-4 shadow-[var(--shadow-sm)] sm:p-5 ${className}`}
    >
      {children}
    </section>
  );
}

export function StatCard({
  label,
  value,
  hint,
}: {
  label: string;
  value: ReactNode;
  hint?: string;
}) {
  return (
    <Panel className="relative overflow-hidden">
      <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-sky via-navy to-lime" />
      <p className="text-xs font-semibold tracking-[0.14em] text-muted uppercase">{label}</p>
      <p className="mt-2 text-3xl font-extrabold tracking-tight text-navy">{value}</p>
      {hint ? <p className="mt-1 text-xs text-muted">{hint}</p> : null}
    </Panel>
  );
}

export function Badge({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: "neutral" | "good" | "warn" | "bad" | "accent";
}) {
  const tones = {
    neutral: "bg-background text-muted border-line",
    good: "bg-[color-mix(in_srgb,var(--lime)_18%,white)] text-[color:#2f6a12] border-[color-mix(in_srgb,var(--lime)_35%,white)]",
    warn: "bg-amber-50 text-amber-900 border-amber-200",
    bad: "bg-rose-50 text-rose-800 border-rose-200",
    accent: "bg-[color-mix(in_srgb,var(--sky)_16%,white)] text-navy border-[color-mix(in_srgb,var(--sky)_35%,white)]",
  } as const;
  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${tones[tone]}`}>
      {children}
    </span>
  );
}

export function Field({
  label,
  children,
  hint,
  error,
}: {
  label: string;
  children: ReactNode;
  hint?: string;
  error?: string | null;
}) {
  return (
    <label className="block text-sm">
      <span className="font-semibold text-navy">{label}</span>
      <div className="mt-1.5">{children}</div>
      {hint ? <span className="mt-1 block text-xs text-muted">{hint}</span> : null}
      {error ? <span className="mt-1 block text-xs text-danger">{error}</span> : null}
    </label>
  );
}

const controlClass =
  "w-full rounded-xl border border-line bg-card px-3 py-2.5 text-base text-foreground shadow-[var(--shadow-sm)] transition placeholder:text-muted/80 hover:border-[color-mix(in_srgb,var(--sky)_45%,var(--line))] focus:border-sky";

export function TextInput(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={`${controlClass} ${props.className ?? ""}`} />;
}

export function TextSelect(props: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={`${controlClass} ${props.className ?? ""}`} />;
}

export function TextTextarea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={`${controlClass} ${props.className ?? ""}`} />;
}

export { PrimaryButton, SecondaryButton, ClientFilterForm } from "@/components/buttons";

/** Use for navigation that should look like SecondaryButton without nesting `<a><button>`. */
export function secondaryLinkClassName(className = "") {
  return `inline-flex items-center justify-center rounded-xl border border-line bg-card px-4 py-2.5 text-sm font-semibold text-navy transition hover:border-sky hover:text-sky ${className}`;
}

export function EmptyState({ title, body }: { title: string; body: string }) {
  return (
    <div className="rounded-[var(--radius-panel)] border border-dashed border-line bg-card/70 px-4 py-12 text-center">
      <p className="font-semibold text-navy">{title}</p>
      <p className="mt-1 text-sm text-muted">{body}</p>
    </div>
  );
}

export function DataTable({
  headers,
  rows,
  dense = false,
}: {
  headers: string[];
  rows: ReactNode[][];
  dense?: boolean;
}) {
  const cellPad = dense ? "px-2.5 py-1.5" : "px-3.5 py-2.5";
  return (
    <div className="overflow-x-auto rounded-2xl border border-line bg-card shadow-[var(--shadow-sm)]">
      <table className="min-w-full border-collapse text-left text-sm">
        <thead className="sticky top-0 z-[1] bg-navy text-white">
          <tr>
            {headers.map((header, headerIndex) => (
              <th
                key={header}
                className={`${cellPad} whitespace-nowrap text-[0.68rem] font-semibold tracking-[0.08em] uppercase ${
                  headerIndex === 0 ? "sticky left-0 z-[2] bg-navy" : ""
                }`}
              >
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td colSpan={headers.length} className="px-3 py-12 text-center text-sm text-muted">
                Nothing to show yet.
              </td>
            </tr>
          ) : (
            rows.map((row, index) => (
              <tr
                key={index}
                className={`align-top border-t border-line/60 transition hover:bg-[color-mix(in_srgb,var(--sky)_7%,white)] ${
                  index % 2 === 0 ? "bg-card" : "bg-[color-mix(in_srgb,var(--navy)_2.5%,white)]"
                }`}
              >
                {row.map((cell, cellIndex) => (
                  <td
                    key={cellIndex}
                    className={`${cellPad} ${
                      cellIndex === 0 ? "sticky left-0 z-[1] bg-inherit font-medium text-navy" : ""
                    }`}
                  >
                    {cell}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

export function Flash({ message }: { message?: string | null }) {
  if (!message) return null;
  const isError = message.toLowerCase().startsWith("error:");
  return (
    <p
      role="status"
      className={`mb-4 rounded-xl border px-3 py-2 text-sm ${
        isError
          ? "border-rose-200 bg-rose-50 text-rose-800"
          : "border-[color-mix(in_srgb,var(--sky)_35%,white)] bg-[color-mix(in_srgb,var(--sky)_10%,white)] text-navy"
      }`}
    >
      {message}
    </p>
  );
}
