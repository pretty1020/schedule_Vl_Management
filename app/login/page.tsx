import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { LoginForm } from "@/app/login/login-form";
import { BrandLogo } from "@/components/brand-logo";
import { getSessionUser } from "@/lib/auth/guard";
import { homePath, proxyRedirect, safeCallbackPath } from "@/lib/auth/permissions";

export const metadata: Metadata = {
  title: "Sign in",
  description: "WFM Commons scheduling and leave management for agents, operations, and workforce teams.",
};

const FEATURES = [
  {
    label: "Schedules",
    title: "One calendar for every role",
    body: "Agents, leads, schedulers, and admins share the same source of truth for shifts, RDOs, and coverage.",
  },
  {
    label: "Leave & swaps",
    title: "VL, swaps, and schedule changes",
    body: "Request time off, shift swaps, or schedule changes with optional Operations approval before Scheduling.",
  },
  {
    label: "Staffing",
    title: "Before / after OU view",
    body: "Schedulers compare over/under staffing impact before approving a schedule change.",
  },
  {
    label: "Notify",
    title: "Automated notifications",
    body: "Leave decisions, swap updates, and status changes land in work and personal inboxes automatically.",
  },
] as const;

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ callbackUrl?: string }>;
}) {
  const user = await getSessionUser();
  const params = await searchParams;
  const callbackUrl = safeCallbackPath(params.callbackUrl);
  if (user) {
    const denied =
      callbackUrl != null
        ? proxyRedirect({ pathname: callbackUrl, loggedIn: true, role: user.role })
        : null;
    redirect(denied ?? callbackUrl ?? homePath(user.role));
  }

  const showDemo = process.env.EMAIL_DEV_MODE === "true";
  const demoPassword = showDemo ? (process.env.SEED_USER_PASSWORD ?? null) : null;
  const demoAdminPassword = showDemo
    ? (process.env.ADMIN_PASSWORD ?? process.env.SEED_USER_PASSWORD ?? null)
    : null;

  return (
    <main className="relative min-h-full overflow-hidden">
      <div className="pointer-events-none absolute inset-0 brand-circuit opacity-40" />
      <div className="pointer-events-none absolute -left-24 top-0 h-72 w-72 rounded-full bg-sky/20 blur-3xl" />
      <div className="pointer-events-none absolute -right-16 bottom-10 h-80 w-80 rounded-full bg-lime/20 blur-3xl" />

      <div className="relative mx-auto grid min-h-full w-full max-w-6xl items-center gap-10 px-4 py-10 lg:grid-cols-[1.05fr_0.95fr] lg:px-8">
        <section className="hidden lg:block">
          <BrandLogo href="/login" />
          <p className="mt-8 text-[0.7rem] font-bold tracking-[0.18em] text-sky uppercase">
            Scheduling & leave management
          </p>
          <h1 className="mt-3 max-w-xl text-5xl font-extrabold tracking-tight text-navy">
            One system for the whole workforce.
          </h1>
          <p className="mt-4 max-w-lg text-base leading-7 text-muted">
            WFM Commons helps agents, operations leaders, schedulers, and admins manage schedules, vacation leave,
            coverage, and shift swaps — with automated notifications when something changes.
          </p>

          <div className="mt-8 rounded-2xl border border-sky/30 bg-gradient-to-br from-[color-mix(in_srgb,var(--sky)_14%,white)] via-card to-[color-mix(in_srgb,var(--lime)_10%,white)] p-5 shadow-[var(--shadow-md)]">
            <p className="text-[0.7rem] font-bold tracking-[0.16em] text-sky uppercase">New · 360° demo tour</p>
            <h2 className="mt-2 text-xl font-extrabold tracking-tight text-navy">
              Explore the full product without signing in
            </h2>
            <p className="mt-2 text-sm leading-6 text-muted">
              Walk schedules, leave slots vs overrides, staffing, swaps, and leadership analytics — plus benefits for
              users and the organization.
            </p>
            <Link
              href="/#demo-tour"
              className="mt-4 inline-flex items-center justify-center rounded-xl bg-navy px-4 py-2.5 text-sm font-semibold text-white shadow-[var(--shadow-sm)] transition hover:bg-[color-mix(in_srgb,var(--navy)_88%,black)]"
            >
              Take the 360° tour
            </Link>
          </div>

          <div className="mt-8 grid max-w-xl gap-3">
            {FEATURES.map((feature) => (
              <div
                key={feature.label}
                className="rounded-2xl border border-line bg-card/90 p-4 shadow-[var(--shadow-sm)]"
              >
                <p className="text-[0.7rem] font-bold tracking-[0.14em] text-sky uppercase">{feature.label}</p>
                <p className="mt-1 text-sm font-semibold text-navy">{feature.title}</p>
                <p className="mt-1 text-sm leading-6 text-muted">{feature.body}</p>
              </div>
            ))}
          </div>

          <div className="mt-8 flex flex-wrap gap-2 text-xs font-semibold text-navy">
            {["Agents", "Operations", "Schedulers", "Admins"].map((role) => (
              <span
                key={role}
                className="rounded-full border border-line bg-card px-3 py-1.5 shadow-[var(--shadow-sm)]"
              >
                {role}
              </span>
            ))}
          </div>
        </section>

        <section className="rounded-[1.5rem] border border-line bg-card p-6 shadow-[var(--shadow-md)] sm:p-8">
          <div className="lg:hidden">
            <BrandLogo href="/login" />
            <p className="mt-4 text-[0.7rem] font-bold tracking-[0.18em] text-sky uppercase">
              Scheduling & leave management
            </p>
            <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-navy">
              One system for the whole workforce.
            </h1>
            <p className="mt-3 text-sm leading-6 text-muted">
              Schedules, leave, coverage, and automated notifications — for agents, operations, schedulers, and admins.
            </p>
            <div className="mt-4 grid gap-2">
              {FEATURES.map((feature) => (
                <div key={feature.label} className="rounded-xl border border-line bg-background/70 px-3 py-2.5">
                  <p className="text-[0.65rem] font-bold tracking-[0.14em] text-sky uppercase">{feature.label}</p>
                  <p className="mt-0.5 text-sm font-semibold text-navy">{feature.title}</p>
                </div>
              ))}
            </div>
          </div>
          <div className="mt-6 rounded-2xl border border-sky/25 bg-[color-mix(in_srgb,var(--sky)_10%,white)] p-4 lg:hidden">
            <p className="text-[0.68rem] font-bold tracking-[0.14em] text-sky uppercase">360° demo tour</p>
            <p className="mt-1 text-sm text-muted">See the full product walkthrough before signing in.</p>
            <Link
              href="/#demo-tour"
              className="mt-3 inline-flex w-full items-center justify-center rounded-xl bg-navy px-4 py-2.5 text-sm font-semibold text-white"
            >
              Take the tour
            </Link>
          </div>
          <p className="mt-6 text-[0.7rem] font-bold tracking-[0.18em] text-sky uppercase lg:mt-0">
            Welcome to WFM Commons
          </p>
          <h2 className="mt-2 text-3xl font-extrabold tracking-tight text-navy">Sign in</h2>
          <p className="mt-2 text-sm leading-6 text-muted">
            Use your work email. Leave and swap updates also go to the personal email on your profile when notifications
            are enabled.
          </p>
          <p className="mt-3 hidden text-sm text-muted lg:block">
            Prefer a walkthrough first?{" "}
            <Link href="/#demo-tour" className="font-semibold text-sky underline-offset-2 hover:underline">
              Take the 360° demo tour
            </Link>
            .
          </p>
          <LoginForm
            callbackUrl={callbackUrl}
            demoPassword={demoPassword}
            demoAdminPassword={demoAdminPassword}
          />
        </section>
      </div>
    </main>
  );
}
