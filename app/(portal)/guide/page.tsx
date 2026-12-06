import Link from "next/link";
import { requireUser } from "@/lib/auth/guard";
import { getApprovalHierarchy } from "@/lib/settings/approval";
import { PageHeader, Panel, secondaryLinkClassName } from "@/components/ui";

export default async function GuidePage() {
  const user = await requireUser();
  const hierarchy = await getApprovalHierarchy(user.siteId);

  return (
    <>
      <PageHeader title="How it works" description="Short steps for the common tasks." />

      <Panel className="mb-6">
        <ol className="space-y-4 text-sm leading-6 text-muted">
          <li>
            <span className="font-semibold text-navy">1. Check your schedule</span> — Open{" "}
            <Link href="/schedule" className="text-sky hover:underline">
              My schedule
            </Link>
            .
          </li>
          <li>
            <span className="font-semibold text-navy">2. Request leave</span> — Use{" "}
            <Link href="/availability" className="text-sky hover:underline">
              Request leave
            </Link>
            . Agents pick calendar days; Scheduling / WFM approve agent VL (Ops can view, not
            approve). Staff use date fields and route to their supervisor first. Schedulers can
            escalate overrides to Director+ when coverage is tight.
          </li>
          <li>
            <span className="font-semibold text-navy">3. Swap a shift</span> — Ask a teammate, they accept
            {hierarchy.swap.requireOps ? ", Ops reviews" : ""}, then{" "}
            {hierarchy.swap.finalApprover === "OPS_LEADER" ? "Ops" : "Scheduler"} finishes.
          </li>
          <li>
            <span className="font-semibold text-navy">4. Change a shift</span> — Submit on{" "}
            <Link href="/schedule-changes" className="text-sky hover:underline">
              Change my shift
            </Link>
            . Reviewers see before/after staffing.
          </li>
          <li>
            <span className="font-semibold text-navy">5. Stay updated</span> — Open Notifications for in-app alerts.
          </li>
        </ol>
      </Panel>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel>
          <h2 className="text-lg font-bold text-navy">Agents</h2>
          <ul className="mt-3 space-y-2 text-sm text-muted">
            <li>Request leave, swaps, or shift changes.</li>
            <li>Watch status under My requests and Notifications.</li>
          </ul>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link href="/availability" className={secondaryLinkClassName()}>
              Request leave
            </Link>
            <Link href="/swaps" className={secondaryLinkClassName()}>
              Swap
            </Link>
          </div>
        </Panel>
        <Panel>
          <h2 className="text-lg font-bold text-navy">Ops &amp; Scheduling</h2>
          <ul className="mt-3 space-y-2 text-sm text-muted">
            <li>Approve leave and schedule changes.</li>
            <li>
              Use{" "}
              <Link href="/console/staffing" className="text-sky hover:underline">
                Weekly staffing
              </Link>{" "}
              for over/under by week.
            </li>
          </ul>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link href="/console/staffing" className={secondaryLinkClassName()}>
              Weekly staffing
            </Link>
            <Link href="/console/schedule-changes" className={secondaryLinkClassName()}>
              Schedule changes
            </Link>
          </div>
        </Panel>
      </div>

      <Panel className="mt-6">
        <h2 className="text-lg font-bold text-navy">Approvals right now</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          {(
            [
              ["Swaps", hierarchy.swap],
              ["Leave", hierarchy.leave],
              ["Schedule changes", hierarchy.scheduleChange],
            ] as const
          ).map(([label, flow]) => (
            <div key={label} className="rounded-2xl border border-line bg-background/70 p-3">
              <p className="text-xs font-bold tracking-[0.12em] text-sky uppercase">{label}</p>
              <p className="mt-2 text-sm text-navy">Ops first: {flow.requireOps ? "Yes" : "No"}</p>
              <p className="text-sm text-muted">Final: {flow.finalApprover}</p>
            </div>
          ))}
        </div>
      </Panel>
    </>
  );
}
