"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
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
  tryLabel: string;
};

const STEPS: TourStep[] = [
  {
    id: "overview",
    eyebrow: "Welcome",
    title: "Schedules, leave, and coverage in one workspace",
    pitch:
      "Agents put in leave and swap requests. Leaders review them with the full picture. No more digging through chats or outdated spreadsheets.",
    benefitUser: "You always know where a request stands.",
    benefitOrg: "The whole team works from the same schedule view.",
    highlights: [
      "Same schedule and request status for every role",
      "Approvals follow how your team already decides",
      "Each decision keeps a short reason you can revisit later",
    ],
    roles: ["Agents", "Ops", "Schedulers", "Directors"],
    accent: "sky",
    preview: "schedule",
    tryLabel: "Peek at a week on the floor",
  },
  {
    id: "agent-portal",
    eyebrow: "For agents",
    title: "Ask for leave or a swap with the facts in front of you",
    pitch:
      "Open your schedule, check what’s still open, then submit. You’ll get updates on your work email — and personal email too, if that’s turned on.",
    benefitUser: "You can see what’s open before you submit.",
    benefitOrg: "Requests come in complete, so leads spend less time chasing details.",
    highlights: [
      "Check open vacation slots before you apply",
      "Ask for a swap or schedule change in the same place",
      "Watch a request move from pending to approved or declined",
    ],
    roles: ["Agents"],
    accent: "lime",
    preview: "leave",
    tryLabel: "Try picking a leave day",
  },
  {
    id: "scheduling",
    eyebrow: "For schedulers & WFM",
    title: "Build the week before it gets busy",
    pitch:
      "Load schedules and staffing needs, compare who you need with who’s already booked, then fix gaps before the week starts.",
    benefitUser: "More time to plan, fewer last-minute surprises.",
    benefitOrg: "Coverage stays steadier across teams and lines of business.",
    highlights: [
      "Compare required vs already scheduled people",
      "Catch short teams early",
      "Notify people when a shift changes",
    ],
    roles: ["Schedulers", "WFM"],
    accent: "navy",
    preview: "staffing",
    tryLabel: "Compare team coverage",
  },
  {
    id: "approvals",
    eyebrow: "Leave decisions",
    title: "Approve from open slots, escalate only when needed",
    pitch:
      "If slots are free, leave can move quickly. If the floor is tight, the right leader can still approve an exception and leave a note explaining why.",
    benefitUser: "You’ll see why a request was approved or declined.",
    benefitOrg: "Rules stay clear, and the floor can still handle exceptions.",
    highlights: [
      "Approve against open slots when capacity allows",
      "Send special cases to Director+ when needed",
      "Keep decline reasons for next week’s planning",
    ],
    roles: ["Schedulers", "Ops", "Directors"],
    accent: "sky",
    preview: "leave",
    tryLabel: "See an approval path",
  },
  {
    id: "dashboard",
    eyebrow: "For managers & directors",
    title: "See how leave lines up with headcount",
    pitch:
      "Look at the week in one place: what was approved, what was declined, why people asked, how many agents are active, and how many schedule changes came in.",
    benefitUser: "You can check coverage without building a separate report.",
    benefitOrg: "Leave decisions stay next to real staffing numbers.",
    highlights: [
      "Approved and declined leave by day",
      "Active headcount beside weekly leave",
      "Schedule-change counts for the same week",
    ],
    roles: ["Managers", "Directors", "WFM"],
    accent: "lime",
    preview: "dashboard",
    tryLabel: "Check this week’s numbers",
  },
  {
    id: "changes-swaps",
    eyebrow: "Day-to-day operations",
    title: "Keep swaps and schedule changes easy to track",
    pitch:
      "A request goes to the right next person — your teammate, ops, or scheduling — so it doesn’t get buried in group chats.",
    benefitUser: "You can always find the status of your request.",
    benefitOrg: "Coverage changes stay visible to the people who need them.",
    highlights: [
      "Teammate accept, then leadership review when needed",
      "Send exceptions up without losing the trail",
      "Open items appear for the role that should act next",
    ],
    roles: ["Agents", "Ops", "Schedulers"],
    accent: "navy",
    preview: "swaps",
    tryLabel: "Tap a request status",
  },
  {
    id: "company",
    eyebrow: "Why teams stick with it",
    title: "Less follow-up for people. Clearer control for leaders.",
    pitch:
      "WFM Commons cuts the chasing, keeps approvals consistent, and gives leaders a simple weekly view of leave and schedule risk.",
    benefitUser: "Straightforward screens that match how the floor works.",
    benefitOrg: "Less ops overhead, and a decision history you can trust.",
    highlights: [
      "Updates go to work and personal email",
      "Access matches each role, from agent to leadership",
      "Built around real call-center workflows",
    ],
    roles: ["Everyone"],
    accent: "sky",
    preview: "governance",
    tryLabel: "See the full picture",
  },
];

function accentBar(accent: TourStep["accent"]) {
  if (accent === "lime") return "from-lime via-sky to-navy";
  if (accent === "navy") return "from-navy via-sky to-lime";
  return "from-sky via-navy to-lime";
}

function Hotspot({
  active,
  children,
  onClick,
}: {
  active: boolean;
  children: ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`w-full rounded-xl border px-3 py-2.5 text-left transition ${
        active
          ? "border-sky bg-[color-mix(in_srgb,var(--sky)_12%,white)] shadow-[var(--shadow-sm)]"
          : "border-line bg-white/90 hover:border-sky/60"
      }`}
    >
      {children}
    </button>
  );
}

function Preview({
  kind,
  pulse,
  onInteract,
}: {
  kind: TourStep["preview"];
  pulse: number;
  onInteract: () => void;
}) {
  const focus = pulse % 4;

  if (kind === "dashboard") {
    const metrics = [
      { label: "Active agents", value: "60", tone: "text-navy" },
      { label: "Approved days", value: String(10 + (pulse % 3)), tone: "text-emerald-700" },
      { label: "Declined", value: String(3 + (pulse % 2)), tone: "text-rose-700" },
    ];
    return (
      <div className="space-y-3">
        <div className="grid grid-cols-3 gap-2">
          {metrics.map((card, i) => (
            <Hotspot key={card.label} active={focus === i} onClick={onInteract}>
              <p className="text-[0.6rem] font-semibold tracking-[0.12em] text-muted uppercase">{card.label}</p>
              <p className={`mt-1 text-xl font-extrabold ${card.tone}`}>{card.value}</p>
            </Hotspot>
          ))}
        </div>
        <Hotspot active={focus === 3} onClick={onInteract}>
          <p className="text-xs font-semibold text-navy">Leave by day</p>
          <div className="mt-3 flex h-16 items-end gap-1.5">
            {[40, 70, 35, 90, 55, 30, 65].map((h, i) => (
              <div key={i} className="flex flex-1 flex-col justify-end gap-1">
                <div
                  className="rounded-t bg-emerald-400/90 transition-all duration-500"
                  style={{ height: `${(h + pulse * 4) % 90}%` }}
                />
                <div className="rounded-t bg-rose-400/80" style={{ height: `${(100 - h) * 0.25}%` }} />
              </div>
            ))}
          </div>
          <p className="mt-2 text-[0.7rem] text-muted">Tap to refresh the weekly pulse</p>
        </Hotspot>
      </div>
    );
  }

  if (kind === "staffing") {
    const teams = [
      { name: "Care Alpha", required: 18, scheduled: 18, status: "Balanced" },
      { name: "Care Beta", required: 18, scheduled: 16 + (pulse % 2), status: pulse % 2 ? "Improving" : "Under" },
      { name: "Sales Alpha", required: 18, scheduled: 17 + (focus === 2 ? 1 : 0), status: "Balanced" },
    ];
    return (
      <div className="space-y-2">
        {teams.map((team, i) => (
          <Hotspot key={team.name} active={focus === i} onClick={onInteract}>
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-navy">{team.name}</p>
                <p className="text-xs text-muted">
                  Needed {team.required} · Scheduled {team.scheduled}
                </p>
              </div>
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                  team.status === "Under" ? "bg-amber-50 text-amber-800" : "bg-emerald-50 text-emerald-800"
                }`}
              >
                {team.status}
              </span>
            </div>
          </Hotspot>
        ))}
      </div>
    );
  }

  if (kind === "swaps") {
    const rows = [
      { title: "Swap · Fri Mid", status: focus === 0 ? "Your turn" : "Awaiting Ops", tone: "warn" as const },
      { title: "Schedule change · Sat", status: focus === 1 ? "In review" : "Awaiting Scheduler", tone: "sky" as const },
      { title: "Swap · Sun Opener", status: "Approved", tone: "good" as const },
    ];
    return (
      <div className="space-y-2">
        {rows.map((row, i) => (
          <Hotspot key={row.title} active={focus === i} onClick={onInteract}>
            <div className="flex items-center justify-between gap-3">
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
          </Hotspot>
        ))}
      </div>
    );
  }

  if (kind === "governance") {
    const items = [
      { t: "Clear path", d: "Who reviews each request" },
      { t: "Traceable", d: "Who decided · why · when" },
      { t: "Notified", d: "Updates to work & personal email" },
      { t: "Scoped", d: "Right access by team & site" },
    ];
    return (
      <div className="grid gap-2 sm:grid-cols-2">
        {items.map((item, i) => (
          <Hotspot key={item.t} active={focus === i} onClick={onInteract}>
            <p className="text-[0.65rem] font-bold tracking-[0.14em] text-sky uppercase">{item.t}</p>
            <p className="mt-1 text-sm font-semibold text-navy">{item.d}</p>
          </Hotspot>
        ))}
      </div>
    );
  }

  const rows =
    kind === "leave"
      ? [
          { day: "Mon", label: focus === 0 ? "Selected · Opener slot" : "Open slot · Opener", ok: true },
          { day: "Tue", label: "2 slots left · Mid", ok: true },
          { day: "Wed", label: "Blocked for the site", ok: false },
          { day: "Thu", label: focus === 3 ? "Ready to submit" : "Pending your choice", ok: focus === 3 },
        ]
      : [
          { day: "Mon", label: "On shift 06:00–15:00", ok: true },
          { day: "Tue", label: "On shift 14:00–23:00", ok: true },
          { day: "Wed", label: "Rest day", ok: false },
          { day: "Thu", label: focus === 3 ? "Highlighted for review" : "On shift 06:00–15:00", ok: true },
        ];

  return (
    <div className="space-y-2">
      {rows.map((row, i) => (
        <Hotspot key={row.day} active={focus === i} onClick={onInteract}>
          <div className="flex items-center gap-3">
            <span className="w-10 text-xs font-bold tracking-wide text-sky uppercase">{row.day}</span>
            <span className="flex-1 text-sm font-semibold text-navy">{row.label}</span>
            <span className={`h-2.5 w-2.5 rounded-full ${row.ok ? "bg-lime" : "bg-amber-400"}`} />
          </div>
        </Hotspot>
      ))}
    </div>
  );
}

export function DemoTour({ autoStart = false }: { autoStart?: boolean }) {
  const steps = useMemo(() => STEPS, []);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(autoStart);
  const [pulse, setPulse] = useState(0);
  const [fadeKey, setFadeKey] = useState(0);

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
    }, 4800);
    return () => window.clearInterval(id);
  }, [playing, steps.length]);

  useEffect(() => {
    setFadeKey((k) => k + 1);
    setPulse(0);
  }, [index]);

  const step = steps[index] ?? steps[0];
  const progress = ((index + 1) / steps.length) * 100;

  function goTo(next: number) {
    setPlaying(false);
    setIndex(next);
  }

  return (
    <section
      id="demo-tour"
      className="relative overflow-hidden rounded-[1.75rem] border border-line bg-card shadow-[var(--shadow-md)]"
    >
      <div className={`absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r ${accentBar(step.accent)} transition-all duration-500`} />
      <div className="pointer-events-none absolute -right-20 -top-24 h-64 w-64 rounded-full bg-sky/15 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-24 -left-16 h-64 w-64 rounded-full bg-lime/15 blur-3xl" />

      <div className="relative grid gap-0 lg:grid-cols-[1.05fr_0.95fr]">
        <div className="border-b border-line p-6 sm:p-8 lg:border-r lg:border-b-0">
          <span className="rounded-full bg-[color-mix(in_srgb,var(--sky)_16%,white)] px-3 py-1 text-[0.68rem] font-bold tracking-[0.14em] text-navy uppercase">
            Interactive product tour
          </span>

          <div key={fadeKey} className="tour-fade-slide">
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
          </div>

          <div className="mt-7">
            <div className="mb-2 flex items-center justify-between text-xs font-semibold">
              <span className="text-muted">
                Stop {index + 1} of {steps.length}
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
              onClick={() => goTo(Math.max(0, index - 1))}
              disabled={index === 0}
              className="rounded-xl border border-line bg-white px-4 py-2.5 text-sm font-semibold text-navy transition hover:border-sky disabled:cursor-not-allowed disabled:opacity-40"
            >
              Back
            </button>
            <button
              type="button"
              onClick={() => goTo(Math.min(steps.length - 1, index + 1))}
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
              {playing ? "Pause tour" : "Play tour"}
            </button>
            {index === steps.length - 1 ? (
              <Link
                href="/login"
                className="inline-flex items-center justify-center rounded-xl bg-gradient-to-r from-navy via-[color-mix(in_srgb,var(--navy)_80%,var(--sky))] to-sky px-4 py-2.5 text-sm font-semibold text-white shadow-[var(--shadow-sm)]"
              >
                Sign in & try the live app
              </Link>
            ) : null}
          </div>
        </div>

        <div className="bg-[linear-gradient(160deg,color-mix(in_srgb,var(--navy)_94%,black),color-mix(in_srgb,var(--navy)_70%,var(--sky)))] p-6 text-white sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-[0.7rem] font-bold tracking-[0.16em] text-sky uppercase">Try it here</p>
              <h3 className="mt-2 text-2xl font-extrabold tracking-tight">Interactive preview</h3>
            </div>
            <button
              type="button"
              onClick={() => {
                setPlaying(false);
                setPulse((p) => p + 1);
              }}
              className="rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-white/20"
            >
              {step.tryLabel}
            </button>
          </div>
          <p className="mt-2 text-sm leading-6 text-sidebar-text">
            Tap cards and rows to explore this stop. Use the dots or list to jump anywhere in the tour.
          </p>

          <div
            key={`${step.id}-${fadeKey}`}
            className="tour-fade-slide mt-6 rounded-2xl border border-white/10 bg-white/95 p-4 text-foreground shadow-[var(--shadow-md)]"
          >
            <Preview
              kind={step.preview}
              pulse={pulse}
              onInteract={() => {
                setPlaying(false);
                setPulse((p) => p + 1);
              }}
            />
          </div>

          <div className="mt-6 grid grid-cols-7 gap-2">
            {steps.map((s, i) => (
              <button
                key={s.id}
                type="button"
                aria-label={`Go to ${s.title}`}
                onClick={() => goTo(i)}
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
                  onClick={() => goTo(i)}
                  className={`w-full rounded-lg px-2.5 py-1.5 text-left text-xs transition ${
                    i === index
                      ? "bg-white/15 font-semibold text-white"
                      : "text-sidebar-muted hover:bg-white/10 hover:text-white"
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
