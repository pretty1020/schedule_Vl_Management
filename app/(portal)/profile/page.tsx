import Link from "next/link";
import { SupervisorCard } from "@/components/supervisor-card";
import { requireUser } from "@/lib/auth/guard";
import { loadUserProfile } from "@/lib/profile/supervisor";
import { Badge, PageHeader, Panel, secondaryLinkClassName } from "@/components/ui";

export default async function ProfilePage() {
  const session = await requireUser();
  const profile = await loadUserProfile(session.id);

  return (
    <>
      <PageHeader
        eyebrow="Workspace"
        title="My profile"
        description={
          profile.isAgent
            ? "Your account details and the supervisor / manager who can see your schedule and requests."
            : "Your account details and the supervisor / manager who can approve your leave and schedule requests."
        }
        actions={
          <Link href="/schedule" className={secondaryLinkClassName()}>
            My schedule
          </Link>
        }
      />

      <div className="mb-6 grid gap-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
        <Panel>
          <p className="text-[0.68rem] font-bold tracking-[0.14em] text-sky uppercase">You</p>
          <h2 className="mt-1 text-2xl font-bold text-navy">{profile.name}</h2>
          <dl className="mt-4 grid gap-3 sm:grid-cols-2">
            <div>
              <dt className="text-xs font-semibold tracking-wide text-muted uppercase">Employee ID</dt>
              <dd className="mt-0.5 font-mono text-sm text-navy">{profile.employeeId}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold tracking-wide text-muted uppercase">Work email</dt>
              <dd className="mt-0.5 text-sm text-navy">{profile.email}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold tracking-wide text-muted uppercase">Role</dt>
              <dd className="mt-1">
                <Badge tone={profile.isAgent ? "neutral" : "accent"}>{profile.roleLabel}</Badge>
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold tracking-wide text-muted uppercase">Job title</dt>
              <dd className="mt-0.5 text-sm text-navy">{profile.jobTitle ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold tracking-wide text-muted uppercase">LOB</dt>
              <dd className="mt-0.5 text-sm text-navy">{profile.lobCode ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold tracking-wide text-muted uppercase">Team</dt>
              <dd className="mt-0.5 text-sm text-navy">{profile.teamCode ?? "—"}</dd>
            </div>
          </dl>
        </Panel>

        <SupervisorCard supervisor={profile.supervisor} isAgent={profile.isAgent} />
      </div>

      <Panel>
        <h3 className="text-sm font-bold text-navy">What your supervisor can do</h3>
        {profile.isAgent ? (
          <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm text-muted">
            <li>View your published schedule and team coverage for your LOB.</li>
            <li>See your vacation leave, shift swap, and schedule-change requests.</li>
            <li>Agent VL is approved by Scheduling / WFM; your supervisor can still review status in the queue.</li>
          </ul>
        ) : (
          <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm text-muted">
            <li>Approve your vacation leave at the supervisor step before Ops / Scheduling.</li>
            <li>Review related schedule requests that route through your reporting line.</li>
            <li>Escalate or coordinate with Scheduling when coverage is tight.</li>
          </ul>
        )}
      </Panel>
    </>
  );
}
