import type { ProfileSupervisor } from "@/lib/profile/supervisor";
import { Badge, Panel } from "@/components/ui";

export function SupervisorCard({
  supervisor,
  isAgent,
  compact = false,
}: {
  supervisor: ProfileSupervisor | null;
  isAgent: boolean;
  compact?: boolean;
}) {
  const title = isAgent ? "Supervisor / Manager" : "Approving supervisor / manager";
  const body = isAgent
    ? "Has access to your schedule and can see your VL, swap, and schedule-change requests."
    : "Can approve your vacation leave and schedule requests (as your immediate supervisor).";

  if (!supervisor) {
    return (
      <Panel className={compact ? "!p-3" : undefined}>
        <p className="text-sm font-semibold text-navy">{title}</p>
        <p className="mt-1 text-sm text-muted">No supervisor is assigned to your profile yet.</p>
      </Panel>
    );
  }

  return (
    <Panel className={compact ? "!p-3" : undefined}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[0.68rem] font-bold tracking-[0.14em] text-sky uppercase">{title}</p>
          <p className={`mt-1 font-bold text-navy ${compact ? "text-base" : "text-lg"}`}>{supervisor.name}</p>
          <p className="mt-0.5 font-mono text-xs text-muted">{supervisor.employeeId}</p>
          {!compact ? (
            <p className="mt-2 max-w-xl text-sm text-muted">{body}</p>
          ) : (
            <p className="mt-1 text-xs text-muted">{body}</p>
          )}
        </div>
        <div className="flex flex-col items-end gap-1.5">
          <Badge tone="accent">{supervisor.roleLabel}</Badge>
          {supervisor.jobTitle ? (
            <span className="text-xs font-medium text-muted">{supervisor.jobTitle}</span>
          ) : null}
          {!compact ? (
            <a href={`mailto:${supervisor.email}`} className="text-xs font-semibold text-sky hover:underline">
              {supervisor.email}
            </a>
          ) : null}
        </div>
      </div>
    </Panel>
  );
}
