import Link from "next/link";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/guard";
import { homePath } from "@/lib/auth/permissions";
import { BrandLogo } from "@/components/brand-logo";
import { DemoTour } from "@/components/demo-tour";
import { Panel, secondaryLinkClassName } from "@/components/ui";

export default async function HomePage() {
  const user = await getSessionUser();
  if (user) redirect(homePath(user.role));

  return (
    <main className="relative min-h-full flex-1 bg-[radial-gradient(1000px_600px_at_20%_-20%,rgba(56,189,248,0.20),transparent),radial-gradient(900px_500px_at_80%_0%,rgba(34,197,94,0.12),transparent)]">
      <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
        <header className="flex items-center justify-between gap-4">
          <BrandLogo href="/" />
          <div className="flex items-center gap-2">
            <Link href="/login" className={secondaryLinkClassName()}>
              Sign in
            </Link>
          </div>
        </header>

        <section className="mt-10 grid gap-6 lg:grid-cols-[1.15fr_0.85fr] lg:items-start">
          <div>
            <p className="text-[0.68rem] font-semibold tracking-[0.16em] text-sky uppercase">
              Scheduling & leave management
            </p>
            <h1 className="mt-3 text-4xl font-extrabold tracking-tight text-navy sm:text-5xl">
              One system for the whole workforce.
            </h1>
            <p className="mt-4 max-w-xl text-base leading-7 text-muted">
              WFM Commons helps agents, operations leaders, schedulers, and admins manage schedules, vacation
              leave, coverage, and shift swaps — with automated notifications and transparent approvals.
            </p>

            <div className="mt-7 flex flex-wrap gap-3">
              <Link
                href="/login"
                className="inline-flex items-center justify-center rounded-xl bg-navy px-4 py-2.5 text-sm font-semibold text-white shadow-[var(--shadow-sm)] transition hover:bg-[color-mix(in_srgb,var(--navy)_88%,black)]"
              >
                Explore the demo
              </Link>
              <Link
                href="#demo-tour"
                className="inline-flex items-center justify-center rounded-xl border border-line bg-card px-4 py-2.5 text-sm font-semibold text-navy transition hover:border-sky hover:text-sky"
              >
                See what it does
              </Link>
            </div>

            <div className="mt-8 grid gap-3 sm:grid-cols-2">
              <Panel className="p-4">
                <p className="text-xs font-semibold tracking-[0.14em] text-muted uppercase">Agents</p>
                <p className="mt-2 text-sm font-semibold text-navy">Request leave & swaps</p>
                <p className="mt-1 text-sm text-muted">Track status, receive updates, and keep your schedule accurate.</p>
              </Panel>
              <Panel className="p-4">
                <p className="text-xs font-semibold tracking-[0.14em] text-muted uppercase">Schedulers & Ops</p>
                <p className="mt-2 text-sm font-semibold text-navy">Plan staffing, approvals, changes</p>
                <p className="mt-1 text-sm text-muted">Upload allocations, decide overrides, and audit every decision.</p>
              </Panel>
            </div>
          </div>

          <div className="space-y-4">
            <Panel className="p-5">
              <h2 className="text-lg font-bold text-navy">Built for real operations</h2>
              <ul className="mt-4 space-y-3 text-sm text-muted">
                <li className="flex gap-3">
                  <span className="mt-0.5 inline-block h-2 w-2 rounded-full bg-emerald-500" />
                  <span>Weekly leave analysis: approved vs rejected, and the reasons.</span>
                </li>
                <li className="flex gap-3">
                  <span className="mt-0.5 inline-block h-2 w-2 rounded-full bg-sky-500" />
                  <span>Production headcount impact: active agents compared to decisions.</span>
                </li>
                <li className="flex gap-3">
                  <span className="mt-0.5 inline-block h-2 w-2 rounded-full bg-lime-400" />
                  <span>Schedule change requests & swaps: routed through your approval hierarchy.</span>
                </li>
              </ul>
            </Panel>

            <Panel className="p-5">
              <h2 className="text-lg font-bold text-navy">Transparent decisions</h2>
              <p className="mt-3 text-sm leading-6 text-muted">
                Every approval step logs who decided what and why, so your team can move fast without losing
                traceability.
              </p>
            </Panel>
          </div>
        </section>

        <section id="demo-tour" className="mt-12">
          <div className="flex items-end justify-between gap-4">
            <div>
              <p className="text-[0.68rem] font-semibold tracking-[0.16em] text-sky uppercase">Demo tour</p>
              <h2 className="mt-2 text-2xl font-bold tracking-tight text-navy">A guided walkthrough (no login required)</h2>
              <p className="mt-2 text-sm leading-6 text-muted">
                Click through the steps below to see what agents, schedulers, and leadership can do.
              </p>
            </div>
          </div>
          <div className="mt-6">
            <DemoTour />
          </div>
        </section>

        <section className="mt-12 grid gap-6 lg:grid-cols-2">
          <Panel className="p-6">
            <h3 className="text-lg font-bold text-navy">Benefits for users</h3>
            <ul className="mt-4 space-y-3 text-sm text-muted">
              <li className="flex gap-3">
                <span className="mt-0.5 inline-block h-2 w-2 rounded-full bg-sky-500" />
                <span>Clear status on requests — from submission to final decision.</span>
              </li>
              <li className="flex gap-3">
                <span className="mt-0.5 inline-block h-2 w-2 rounded-full bg-emerald-500" />
                <span>Less manual follow-up because notifications go to the right people.</span>
              </li>
              <li className="flex gap-3">
                <span className="mt-0.5 inline-block h-2 w-2 rounded-full bg-lime-400" />
                <span>Faster resolution through routed approvals and auditable decision notes.</span>
              </li>
            </ul>
          </Panel>

          <Panel className="p-6">
            <h3 className="text-lg font-bold text-navy">Benefits for your organization</h3>
            <ul className="mt-4 space-y-3 text-sm text-muted">
              <li className="flex gap-3">
                <span className="mt-0.5 inline-block h-2 w-2 rounded-full bg-emerald-500" />
                <span>Accurate weekly planning with headcount impact visibility.</span>
              </li>
              <li className="flex gap-3">
                <span className="mt-0.5 inline-block h-2 w-2 rounded-full bg-sky-500" />
                <span>Consistent governance using your approval hierarchy.</span>
              </li>
              <li className="flex gap-3">
                <span className="mt-0.5 inline-block h-2 w-2 rounded-full bg-lime-400" />
                <span>Better reporting: approved/rejected trends and schedule-change activity.</span>
              </li>
            </ul>
          </Panel>
        </section>

        <section className="mt-12">
          <Panel className="p-7">
            <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
              <div>
                <h3 className="text-xl font-bold text-navy">Ready to explore the demo?</h3>
                <p className="mt-2 text-sm leading-6 text-muted">
                  Sign in with the built-in demo accounts to try requests, approvals, uploads, and the analytics dashboard.
                </p>
              </div>
              <div className="flex gap-3">
                <Link
                  href="/login"
                  className="inline-flex items-center justify-center rounded-xl bg-navy px-4 py-2.5 text-sm font-semibold text-white shadow-[var(--shadow-sm)] transition hover:bg-[color-mix(in_srgb,var(--navy)_88%,black)]"
                >
                  Sign in to try it
                </Link>
              </div>
            </div>
          </Panel>
        </section>
      </div>
    </main>
  );
}
