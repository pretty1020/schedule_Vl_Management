"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Badge, Panel } from "@/components/ui";

type TourStep = {
  id: string;
  title: string;
  tagline: string;
  bullets: string[];
  audience: Array<"AGENTS" | "SCHEDULER" | "OPS" | "DIRECTOR">;
};

function audienceBadges(audience: TourStep["audience"]) {
  const tones: Record<TourStep["audience"][number], "accent" | "good" | "warn" | "bad" | "neutral"> = {
    AGENTS: "accent",
    SCHEDULER: "good",
    OPS: "warn",
    DIRECTOR: "bad",
  };

  return audience.map((role) => (
    <Badge key={role} tone={tones[role]}>
      {role}
    </Badge>
  ));
}

export function DemoTour() {
  const steps = useMemo<TourStep[]>(
    () => [
      {
        id: "overview",
        title: "What you can do in one place",
        tagline: "Schedules, leave, swaps, approvals, and analytics — in a single workflow.",
        audience: ["AGENTS", "SCHEDULER", "OPS", "DIRECTOR"],
        bullets: [
          "Agents request leave (VL) and shift swaps from their portal.",
          "Schedulers and Ops plan staffing and decide overrides.",
          "Leadership gets visibility into decisions and schedule-change activity.",
          "All steps are auditable with clear decision notes.",
        ],
      },
      {
        id: "schedules",
        title: "Plan staffing with upload + constraints",
        tagline: "Upload schedule inputs, lock them down, and keep OU logic consistent.",
        audience: ["SCHEDULER", "OPS"],
        bullets: [
          "Upload schedules and staffing inputs per LOB/team.",
          "Edits and commits are validated to keep operations consistent.",
          "Over/under staffing and recalculated OU summaries keep planning accurate.",
          "Changes trigger the right notifications and review steps.",
        ],
      },
      {
        id: "leave-slots",
        title: "Leave approvals: slots vs overrides",
        tagline: "Approved leave follows the remaining slot rules; overrides route to the right approver.",
        audience: ["AGENTS", "SCHEDULER", "OPS", "DIRECTOR"],
        bullets: [
          "Leave requests apply to available VL slots when possible.",
          "If slots are insufficient or policy requires, requests move into approval steps.",
          "Director+ overrides are tracked separately for governance.",
          "Rejections include reasons, so future planning improves.",
        ],
      },
      {
        id: "coverage-analysis",
        title: "Coverage insights for weekly decisions",
        tagline: "Understand how decisions impact production headcount.",
        audience: ["SCHEDULER", "OPS", "DIRECTOR"],
        bullets: [
          "Dashboard shows approved vs rejected leave per day (with top reasons).",
          "Production headcount (active agents) is compared to leave approvals/rejections weekly.",
          "Slot-based approvals vs override approvals are broken out for transparency.",
          "Schedule change requests are summarized alongside leave decisions.",
        ],
      },
      {
        id: "schedule-changes",
        title: "Schedule change requests (requests & routing)",
        tagline: "Request shift changes and route them through your approval hierarchy.",
        audience: ["AGENTS", "SCHEDULER", "OPS", "DIRECTOR"],
        bullets: [
          "Create schedule-change requests tied to affected shift dates.",
          "Approvals follow the configured decision gates based on your hierarchy.",
          "Schedule changes show up in the weekly analytics view for leadership.",
          "Decision statuses are visible end-to-end.",
        ],
      },
      {
        id: "swaps",
        title: "Shift swaps: request, validate, and finalize",
        tagline: "Swaps are processed safely with validation and escalation.",
        audience: ["AGENTS", "SCHEDULER", "OPS", "DIRECTOR"],
        bullets: [
          "Request swaps with required shift/date validation.",
          "Routing and escalation follow the same governance patterns as leave.",
          "Open and awaiting items are visible in the console for operations.",
          "Every decision remains traceable.",
        ],
      },
    ],
    [],
  );

  const [index, setIndex] = useState(0);
  const step = steps[index] ?? steps[0];

  const isFirst = index === 0;
  const isLast = index === steps.length - 1;

  return (
    <div className="grid gap-4 lg:grid-cols-[0.95fr_1.05fr]">
      <div className="space-y-3">
        <Panel className="p-4">
          <p className="text-xs font-semibold tracking-[0.14em] text-muted uppercase">Steps</p>
          <div className="mt-3 space-y-2">
            {steps.map((s, i) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setIndex(i)}
                className={`w-full rounded-xl border px-3 py-2 text-left transition ${
                  i === index
                    ? "border-sky bg-[color-mix(in_srgb,var(--sky)_12%,white)]"
                    : "border-line bg-card hover:border-sky"
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <span className="text-sm font-semibold text-navy">{i + 1}. {s.title}</span>
                  <span className="text-xs font-mono text-muted">{s.audience.length} roles</span>
                </div>
                <p className="mt-1 text-xs text-muted">{s.tagline}</p>
              </button>
            ))}
          </div>
        </Panel>

        <Panel className="p-4">
          <p className="text-xs font-semibold tracking-[0.14em] text-muted uppercase">Tip</p>
          <p className="mt-2 text-sm text-muted">
            For a full end-to-end experience, sign in using demo accounts — the tour content mirrors the real workflow.
          </p>
          <div className="mt-3">
            <Link
              href="/login"
              className="w-full inline-flex items-center justify-center rounded-xl border border-line bg-card px-4 py-2.5 text-sm font-semibold text-navy transition hover:border-sky hover:text-sky"
            >
              Open demo accounts
            </Link>
          </div>
        </Panel>
      </div>

      <div>
        <Panel className="p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <div className="flex flex-wrap gap-2">{audienceBadges(step.audience)}</div>
              <h3 className="mt-3 text-2xl font-extrabold tracking-tight text-navy">{step.title}</h3>
              <p className="mt-2 text-sm leading-6 text-muted">{step.tagline}</p>
            </div>
            <div className="rounded-2xl border border-line bg-card/70 px-4 py-3">
              <p className="text-xs font-semibold tracking-[0.14em] text-muted uppercase">Progress</p>
              <p className="mt-1 text-2xl font-extrabold text-navy">
                {index + 1}/{steps.length}
              </p>
            </div>
          </div>

          <ul className="mt-5 space-y-3 text-sm text-muted">
            {step.bullets.map((b) => (
              <li key={b} className="flex gap-3">
                <span className="mt-0.5 inline-block h-2 w-2 rounded-full bg-sky" />
                <span>{b}</span>
              </li>
            ))}
          </ul>

          <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex gap-3">
              <button
                type="button"
                disabled={isFirst}
                onClick={() => setIndex((i) => Math.max(0, i - 1))}
                className="inline-flex items-center justify-center rounded-xl border border-line bg-card px-4 py-2.5 text-sm font-semibold text-navy transition disabled:cursor-not-allowed disabled:opacity-50"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={isLast}
                onClick={() => setIndex((i) => Math.min(steps.length - 1, i + 1))}
                className="inline-flex items-center justify-center rounded-xl border border-line bg-card px-4 py-2.5 text-sm font-semibold text-navy transition disabled:cursor-not-allowed disabled:opacity-50"
              >
                Next
              </button>
            </div>

            {isLast ? (
              <Link
                href="/login"
                className="w-full sm:w-auto inline-flex items-center justify-center rounded-xl bg-navy px-4 py-2.5 text-sm font-semibold text-white shadow-[var(--shadow-sm)] transition hover:bg-[color-mix(in_srgb,var(--navy)_88%,black)]"
              >
                Sign in with demo accounts
              </Link>
            ) : (
              <p className="text-xs text-muted">Use Next to continue the tour.</p>
            )}
          </div>
        </Panel>
      </div>
    </div>
  );
}

