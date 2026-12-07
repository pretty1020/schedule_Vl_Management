import Link from "next/link";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/guard";
import { homePath } from "@/lib/auth/permissions";
import { BrandLogo } from "@/components/brand-logo";
import { DemoTour } from "@/components/demo-tour";
import { secondaryLinkClassName } from "@/components/ui";

export default async function HomePage() {
  const user = await getSessionUser();
  if (user) redirect(homePath(user.role));

  return (
    <main className="relative min-h-full flex-1 overflow-hidden">
      <div className="pointer-events-none absolute inset-0 brand-circuit opacity-35" />
      <div className="pointer-events-none absolute -left-24 top-0 h-80 w-80 rounded-full bg-sky/20 blur-3xl" />
      <div className="pointer-events-none absolute -right-20 top-40 h-96 w-96 rounded-full bg-lime/15 blur-3xl" />

      <div className="relative mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 lg:px-8 lg:py-12">
        <header className="flex items-center justify-between gap-4">
          <BrandLogo href="/" />
          <div className="flex flex-wrap items-center gap-2">
            <a
              href="#demo-tour"
              className="inline-flex items-center justify-center rounded-xl bg-gradient-to-r from-sky to-[color-mix(in_srgb,var(--sky)_55%,var(--navy))] px-4 py-2.5 text-sm font-semibold text-white shadow-[var(--shadow-sm)] transition hover:brightness-105"
            >
              Take the 360° tour
            </a>
            <Link href="/login" className={secondaryLinkClassName()}>
              Sign in
            </Link>
          </div>
        </header>

        <section className="mt-10 max-w-3xl">
          <p className="text-[0.7rem] font-bold tracking-[0.18em] text-sky uppercase">
            Scheduling & leave management
          </p>
          <h1 className="mt-3 text-4xl font-extrabold tracking-tight text-navy sm:text-6xl">
            See the whole workforce system — before you sign in.
          </h1>
          <p className="mt-4 max-w-2xl text-base leading-7 text-muted sm:text-lg">
            A catchy 360° walkthrough of schedules, VL leave, swaps, staffing, approvals, and leadership analytics —
            built for agents, operations, schedulers, and directors.
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <a
              href="#demo-tour"
              className="inline-flex items-center justify-center rounded-xl bg-navy px-5 py-3 text-sm font-semibold text-white shadow-[var(--shadow-sm)] transition hover:bg-[color-mix(in_srgb,var(--navy)_88%,black)]"
            >
              Start demo tour
            </a>
            <Link
              href="/login"
              className="inline-flex items-center justify-center rounded-xl border border-line bg-card px-5 py-3 text-sm font-semibold text-navy transition hover:border-sky hover:text-sky"
            >
              Jump to sign in
            </Link>
          </div>
        </section>

        <div className="mt-10">
          <DemoTour autoStart />
        </div>

        <section className="mt-10 grid gap-4 md:grid-cols-2">
          <div className="rounded-[1.25rem] border border-line bg-card/95 p-6 shadow-[var(--shadow-sm)]">
            <p className="text-[0.68rem] font-bold tracking-[0.14em] text-sky uppercase">Benefits for users</p>
            <ul className="mt-4 space-y-3 text-sm leading-6 text-muted">
              <li>Clear request status from submit to decision</li>
              <li>Less chasing — notifications go to the right people</li>
              <li>Slot visibility before applying for leave</li>
            </ul>
          </div>
          <div className="rounded-[1.25rem] border border-line bg-card/95 p-6 shadow-[var(--shadow-sm)]">
            <p className="text-[0.68rem] font-bold tracking-[0.14em] text-[color:#2f6a12] uppercase">
              Benefits for the organization
            </p>
            <ul className="mt-4 space-y-3 text-sm leading-6 text-muted">
              <li>Weekly headcount impact vs approved / rejected leave</li>
              <li>Governed overrides and Director+ escalation</li>
              <li>Audit-ready decisions across LOBs and teams</li>
            </ul>
          </div>
        </section>
      </div>
    </main>
  );
}
