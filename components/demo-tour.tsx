"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";

type TourStep = {
  id: string;
  eyebrow: string;
  title: string;
  pitch: string;
  benefitUser: string;
  benefitOrg: string;
  highlights: string[];
  roles: string[];
  accent: "sky" | "lime" | "navy";
  preview: "schedule" | "leave" | "staffing" | "dashboard" | "swaps" | "governance";
};

const STEPS: TourStep[] = [
  {
    id: "overview",
    eyebrow: "360° product tour",
    title: "One workspace. Every workforce moment.",
    pitch:
      "From agent requests to director-level overrides — schedules, leave, swaps, staffing, and analytics live in one branded system.",
    benefitUser: "Less chasing. Clear status. Faster answers.",
    benefitOrg: "One source of truth for coverage and decisions.",
    highlights: [
      "Agents, Ops, Schedulers, Directors, and Admins share the same live truth",
      "Approvals follow your hierarchy — not inbox archaeology",
      "Every decision is auditable with reasons and timestamps",
    ],
    roles: ["Agents", "Ops", "Schedulers", "Directors"],
    accent: "sky",
    preview: "schedule",
  },
  {
    id: "agent-portal",
    eyebrow: "For agents",
    title: "Request leave & swaps without the guesswork",
    pitch:
      "See your calendar, available VL slots by bucket, and the status of every request — with notifications to work and personal email.",
    benefitUser: "Know what’s available before you ask.",
    benefitOrg: "Fewer incomplete requests and back-and-forth.",
    highlights: [
      "Apply VL against real slot availability",
      "Request shift swaps and schedule changes in-app",
      "Track pending → approved / rejected without chasing leads",
    ],
    roles: ["Agents"],
    accent: "lime",
    preview: "leave",
  },
  {
    id: "scheduling",
    eyebrow: "For schedulers & WFM",
    title: "Upload, plan, and lock staffing with confidence",
    pitch:
      "Bring schedules and over/under staffing in via CSV, edit live, and keep OU recalculation aligned before anyone commits.",
    benefitUser: "Plan weeks, not fire drills.",
    benefitOrg: "Consistent staffing math across LOBs and teams.",
    highlights: [
      "Schedule + staffing uploads with validation",
      "Weekly OU before/after views",
      "Edit schedule with notify-on-change",
    ],
    roles: ["Schedulers", "WFM"],
    accent: "navy",
    preview: "staffing",
  },
  {
    id: "approvals",
    eyebrow: "Leave governance",
    title: "Slots first. Overrides when leadership says so.",
    pitch:
      "Approved leave can come from remaining slots — or override / Director+ clearance when coverage needs a judgment call.",
    benefitUser: "Transparent why a request moved or stopped.",
    benefitOrg: "Policy stays enforceable without freezing the floor.",
    highlights: [
      "Slot-based approvals vs override path",
      "Director+ escalation for exception cases",
      "Rejection reasons feed next week’s planning",
    ],
    roles: ["Schedulers", "Ops", "Directors"],
    accent: "sky",
    preview: "leave",
  },
  {
    id: "dashboard",
    eyebrow: "Leadership lens",
    title: "See leave impact vs production headcount",
    pitch:
      "Weekly dashboard: approved vs rejected by day, top reasons, active agent headcount, slot vs override mix, and schedule-change volume.",
    benefitUser: "Leaders answer “are we covered?” in seconds.",
    benefitOrg: "Decisions tied to real production capacity.",
    highlights: [
      "Approved / rejected leave per day",
      "Active headcount vs weekly leave",
      "Schedule change request summary",
    ],
    roles: ["Managers", "Directors", "WFM"],
    accent: "lime",
    preview: "dashboard",
  },
  {
    id: "changes-swaps",
    eyebrow: "Live operations",
    title: "Swaps & schedule changes — routed, not lost",
    pitch:
      "Shift swaps and schedule-change requests move through the same approval gates, with console queues for Ops and Scheduling.",
    benefitUser: "Requests don’t die in chat threads.",
    benefitOrg: "Coverage changes stay governed and visible.",
    highlights: [
      "Counterpart accept + leadership gates",
      "Escalate when policy requires",
      "Open items visible to the right role",
    ],
    roles: ["Agents", "Ops", "Schedulers"],
    accent: "navy",
    preview: "swaps",
  },
  {
    id: "company",
    eyebrow: "Why organizations choose it",
    title: "Speed for people. Control for the business.",
    pitch:
      "WFM Commons cuts manual follow-up, hardens approval discipline, and gives leadership a weekly readout of leave and schedule risk.",
    benefitUser: "A modern portal people actually want to use.",
    benefitOrg: "Lower ops load, better coverage discipline, audit-ready history.",
    highlights: [
      "Automated notifications to work + personal email",
      "Role-based access from agent to admin",
      "Neon-ready data + Resend notifications for production",
    ],
    roles: ["Everyone"],
    accent: "sky",
    preview: "governance",
  },
];

function accentBar(accent: TourStep["accent"]) {
  if (accent === "lime") return "from-lime via-sky to-navy";
  if (accent === "navy") return "from-navy via-sky to-lime";
  return "from-sky via-navy to-lime";
}

function Preview({ kind }: { kind: TourStep["preview"] }) {
  if (kind === "dashboard") {
    return (
      <div className="space-y-3">
        <div className="grid grid-cols-3 gap-2">
          {[
            { label: "Active agents", value: "60", tone: "text-navy" },
            { label: "Approved days", value: "12", tone: "text-emerald-700" },
            { label: "Rejected", value: "4", tone: "text-rose-700" },
          ].map((card) => (
            <div key={card.label} className="rounded-xl border border-line bg-white/90 p-3">
              <p className="text-[0.6rem] font-semibold tracking-[0.12em] text-muted uppercase">{card.label}</p>
              <p className={`mt-1 text-xl font-extrabold ${card.tone}`}>{card.value}</p>
            </div>
          ))}
        </div>
        <div className="rounded-xl border border-line bg-white/90 p-3">
          <p className="text-xs font-semibold text-navy">Leave by day</p>
          <div className="mt-3 flex h-16 items-end gap-1.5">
            {[40, 70, 35, 90, 55, 30, 65].map((h, i) => (
              <div key={i} className="flex flex-1 flex-col justify-end gap-1">
                <div className="rounded-t bg-emerald-400/90" style={{ height: `${h * 0.45}%` }} />
                <div className="rounded-t bg-rose-400/80" style={{ height: `${(100 - h) * 0.25}%` }} />
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (kind === "staffing") {
    return (
      <div className="space-y-2">
        {["Care Alpha", "Care Beta", "Sales Alpha"].map((team, i) => (
          <div key={team} className="flex items-center justify-between rounded-xl border border-line bg-white/90 px-3 py-2.5">
            <div>
              <p className="text-sm font-semibold text-navy">{team}</p>
              <p className="text-xs text-muted">Required 18 · Scheduled {16 + i}</p>
            </div>
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                i === 1 ? "bg-amber-50 text-amber-800" : "bg-emerald-50 text-emerald-800"
              }`}
            >
              {i === 1 ? "Under" : "Balanced"}
            </span>
          </div>
        ))}
      </div>
    );
  }

  if (kind === "swaps") {
    return (
      <div className="space-y-2">
        {[
          { title: "Swap · Dec 12 Mid", status: "Awaiting Ops", tone: "warn" },
          { title: "Schedule change · Dec 14", status: "Awaiting Scheduler", tone: "sky" },
          { title: "Swap · Dec 18 Opener", status: "Approved", tone: "good" },
        ].map((row) => (
          <div key={row.title} className="flex items-center justify-between rounded-xl border border-line bg-white/90 px-3 py-2.5">
            <p className="text-sm font-semibold text-navy">{row.title}</p>
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                row.tone === "good"
                  ? "bg-emerald-50 text-emerald-800"
                  : row.tone === "warn"
                    ? "bg-amber-50 text-amber-900"
                    : "bg-[color-mix(in_srgb,var(--sky)_16%,white)] text-navy"
              }`}
            >
              {row.status}
            </span>
          </div>
        ))}
      </div>
    );
  }

  if (kind === "governance") {
    return (
      <div className="grid gap-2 sm:grid-cols-2">
        {[
          { t: "Hierarchy", d: "Ops → Scheduler → Director+" },
          { t: "Audit", d: "Who decided · why · when" },
          { t: "Notify", d: "Work + personal email" },
          { t: "Scope", d: "Site · LOB · team grants" },
        ].map((item) => (
          <div key={item.t} className="rounded-xl border border-line bg-white/90 p-3">
            <p className="text-[0.65rem] font-bold tracking-[0.14em] text-sky uppercase">{item.t}</p>
            <p className="mt-1 text-sm font-semibold text-navy">{item.d}</p>
          </div>
        ))}
      </div>
    );
  }

  // schedule + leave default
  return (
    <div className="space-y-2">
      {[
        { day: "Mon", label: kind === "leave" ? "VL slot · Opener" : "WORK 06:00–15:00", ok: true },
        { day: "Tue", label: kind === "leave" ? "2 slots left · Mid" : "WORK 14:00–23:00", ok: true },
        { day: "Wed", label: kind === "leave" ? "Blackout" : "RDO", ok: false },
        { day: "Thu", label: kind === "leave" ? "Awaiting Scheduler" : "WORK 06:00–15:00", ok: kind !== "leave" },
      ].map((row) => (
        <div key={row.day} className="flex items-center gap-3 rounded-xl border border-line bg-white/90 px-3 py-2.5">
          <span className="w-10 text-xs font-bold tracking-wide text-sky uppercase">{row.day}</span>
          <span className="flex-1 text-sm font-semibold text-navy">{row.label}</span>
          <span className={`h-2.5 w-2.5 rounded-full ${row.ok ? "bg-lime" : "bg-amber-400"}`} />
        </div>
      ))}
    </div>
  );
}

export function DemoTour({ autoStart = false }: { autoStart?: boolean }) {
  const steps = useMemo(() => STEPS, []);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(autoStart);

  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => {
      setIndex((current) => {
        if (current >= steps.length - 1) {
          setPlaying(false);
          return current;
        }
        return current + 1;
      });
    }, 4200);
    return () => window.clearInterval(id);
  }, [playing, steps.length]);

  const step = steps[index] ?? steps[0];
  const progress = ((index + 1) / steps.length) * 100;

  return (
    <section
      id="demo-tour"
      className="relative overflow-hidden rounded-[1.75rem] border border-line bg-card shadow-[var(--shadow-md)]"
    >
      <div className={`absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r ${accentBar(step.accent)}`} />
      <div className="pointer-events-none absolute -right-20 -top-24 h-64 w-64 rounded-full bg-sky/15 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-24 -left-16 h-64 w-64 rounded-full bg-lime/15 blur-3xl" />

      <div className="relative grid gap-0 lg:grid-cols-[1.05fr_0.95fr]">
        <div className="border-b border-line p-6 sm:p-8 lg:border-r lg:border-b-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-[color-mix(in_srgb,var(--sky)_16%,white)] px-3 py-1 text-[0.68rem] font-bold tracking-[0.14em] text-navy uppercase">
              Live demo tour
            </span>
            <span className="rounded-full border border-line bg-white px-3 py-1 text-[0.68rem] font-semibold text-muted">
              No login required
            </span>
          </div>

          <p className="mt-5 text-[0.7rem] font-bold tracking-[0.16em] text-sky uppercase">{step.eyebrow}</p>
          <h2 className="mt-2 text-3xl font-extrabold tracking-tight text-navy sm:text-4xl">{step.title}</h2>
          <p className="mt-3 max-w-xl text-base leading-7 text-muted">{step.pitch}</p>

          <div className="mt-5 flex flex-wrap gap-2">
            {step.roles.map((role) => (
              <span
                key={role}
                className="rounded-full border border-line bg-white px-3 py-1.5 text-xs font-semibold text-navy shadow-[var(--shadow-sm)]"
              >
                {role}
              </span>
            ))}
          </div>

          <ul className="mt-6 space-y-3">
            {step.highlights.map((item) => (
              <li key={item} className="flex gap-3 text-sm leading-6 text-muted">
                <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-sky" />
                <span>{item}</span>
              </li>
            ))}
          </ul>

          <div className="mt-6 grid gap-3 sm:grid-cols-2">
            <div className="rounded-2xl border border-sky/25 bg-[color-mix(in_srgb,var(--sky)_8%,white)] p-4">
              <p className="text-[0.65rem] font-bold tracking-[0.14em] text-sky uppercase">For users</p>
              <p className="mt-1 text-sm font-semibold text-navy">{step.benefitUser}</p>
            </div>
            <div className="rounded-2xl border border-lime/30 bg-[color-mix(in_srgb,var(--lime)_12%,white)] p-4">
              <p className="text-[0.65rem] font-bold tracking-[0.14em] text-[color:#2f6a12] uppercase">For the org</p>
              <p className="mt-1 text-sm font-semibold text-navy">{step.benefitOrg}</p>
            </div>
          </div>

          <div className="mt-7">
            <div className="mb-2 flex items-center justify-between text-xs font-semibold">
              <span className="text-muted">
                Step {index + 1} of {steps.length}
              </span>
              <span className="font-mono text-navy">{Math.round(progress)}%</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-[color-mix(in_srgb,var(--navy)_8%,white)]">
              <div
                className={`h-full rounded-full bg-gradient-to-r ${accentBar(step.accent)} transition-all duration-500`}
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>

          <div className="mt-6 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setIndex((i) => Math.max(0, i - 1))}
              disabled={index === 0}
              className="rounded-xl border border-line bg-white px-4 py-2.5 text-sm font-semibold text-navy transition hover:border-sky disabled:cursor-not-allowed disabled:opacity-40"
            >
              Back
            </button>
            <button
              type="button"
              onClick={() => {
                setPlaying(false);
                setIndex((i) => Math.min(steps.length - 1, i + 1));
              }}
              disabled={index === steps.length - 1}
              className="rounded-xl bg-navy px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[color-mix(in_srgb,var(--navy)_88%,black)] disabled:cursor-not-allowed disabled:opacity-40"
            >
              Next stop
            </button>
            <button
              type="button"
              onClick={() => setPlaying((p) => !p)}
              className="rounded-xl border border-sky/40 bg-[color-mix(in_srgb,var(--sky)_12%,white)] px-4 py-2.5 text-sm font-semibold text-navy transition hover:border-sky"
            >
              {playing ? "Pause autoplay" : "Play 360° tour"}
            </button>
            {index === steps.length - 1 ? (
              <Link
                href="/login"
                className="inline-flex items-center justify-center rounded-xl bg-gradient-to-r from-navy via-[color-mix(in_srgb,var(--navy)_80%,var(--sky))] to-sky px-4 py-2.5 text-sm font-semibold text-white shadow-[var(--shadow-sm)]"
              >
                Sign in & try it
              </Link>
            ) : null}
          </div>
        </div>

        <div className="bg-[linear-gradient(160deg,color-mix(in_srgb,var(--navy)_94%,black),color-mix(in_srgb,var(--navy)_70%,var(--sky)))] p-6 text-white sm:p-8">
          <p className="text-[0.7rem] font-bold tracking-[0.16em] text-sky uppercase">Interactive preview</p>
          <h3 className="mt-2 text-2xl font-extrabold tracking-tight">What it feels like</h3>
          <p className="mt-2 text-sm leading-6 text-sidebar-text">
            A snapshot of the experience for this stop — schedules, leave, staffing, and leadership views.
          </p>

          <div className="mt-6 rounded-2xl border border-white/10 bg-white/95 p-4 text-foreground shadow-[var(--shadow-md)]">
            <Preview kind={step.preview} />
          </div>

          <div className="mt-6 grid grid-cols-4 gap-2 sm:grid-cols-7">
            {steps.map((s, i) => (
              <button
                key={s.id}
                type="button"
                aria-label={`Go to ${s.title}`}
                onClick={() => {
                  setPlaying(false);
                  setIndex(i);
                }}
                className={`h-2.5 rounded-full transition ${
                  i === index ? "bg-sky" : i < index ? "bg-lime/80" : "bg-white/25 hover:bg-white/45"
                }`}
              />
            ))}
          </div>

          <ol className="mt-5 space-y-1.5">
            {steps.map((s, i) => (
              <li key={s.id}>
                <button
                  type="button"
                  onClick={() => {
                    setPlaying(false);
                    setIndex(i);
                  }}
                  className={`w-full rounded-lg px-2.5 py-1.5 text-left text-xs transition ${
                    i === index ? "bg-white/15 font-semibold text-white" : "text-sidebar-muted hover:bg-white/10 hover:text-white"
                  }`}
                >
                  {i + 1}. {s.eyebrow}
                </button>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
