import {
  decideLeaveAction,
  escalateLeaveToDirectorAction,
} from "@/app/actions/leave";
import { requirePermission } from "@/lib/auth/guard";
import { hasPermission, isDirectorPlus, isOpsRole } from "@/lib/auth/permissions";
import { prisma } from "@/lib/db/prisma";
import { leaveSlotSnapshotsForDates } from "@/lib/leave/availability-snapshot";
import {
  canApproveAgentLeave,
  canDecideLeave,
  canEscalateLeaveToDirector,
  canViewLeaveAsLeader,
  getApprovalHierarchy,
} from "@/lib/settings/approval";
import { listAccessibleLobs } from "@/lib/scope";
import {
  Badge,
  DataTable,
  EmptyState,
  Field,
  PageHeader,
  Panel,
  ClientFilterForm,
  PrimaryButton,
  SecondaryButton,
  StatCard,
  TextInput,
  TextSelect,
} from "@/components/ui";

const ACTIONABLE = [
  "PENDING",
  "AWAITING_SUPERVISOR",
  "AWAITING_OPS",
  "AWAITING_SCHEDULER",
  "AWAITING_DIRECTOR",
  "WAITLISTED",
] as const;

function toneBadge(tone: string) {
  if (tone === "available") return "good" as const;
  if (tone === "limited") return "warn" as const;
  if (tone === "waitlist") return "accent" as const;
  return "bad" as const;
}

export default async function QueuePage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; lobId?: string }>;
}) {
  const actor = await requirePermission("leave:decide");
  const params = await searchParams;
  const hierarchy = await getApprovalHierarchy(actor.siteId);
  const canEscalate = canEscalateLeaveToDirector(actor.role) && hasPermission(actor.role, "leave:escalate");
  const lobs = await listAccessibleLobs(actor.id, actor.role, actor.siteId);
  const lobIds = lobs.map((lob) => lob.id);
  const status = params.status ?? "OPEN";

  const dbActor = await prisma.user.findUniqueOrThrow({
    where: { id: actor.id },
    select: { teamId: true, isTeamLead: true },
  });

  const requests = await prisma.leaveRequest.findMany({
    where: {
      siteId: actor.siteId,
      lobId: params.lobId ? params.lobId : { in: lobIds },
      ...(status === "ALL"
        ? {}
        : status === "OPEN"
          ? { status: { in: [...ACTIONABLE] } }
          : { status: status as "PENDING" }),
    },
    include: {
      user: {
        select: {
          id: true,
          name: true,
          employeeId: true,
          supervisorId: true,
          role: true,
          teamId: true,
        },
      },
      dates: { orderBy: { date: "asc" } },
      leaveType: true,
      lob: true,
    },
    orderBy: [{ slaDueAt: "asc" }, { submittedAt: "asc" }],
    take: 120,
  });

  const visible = requests.filter((request) =>
    canViewLeaveAsLeader({
      actorId: actor.id,
      actorRole: actor.role,
      actorTeamId: dbActor.teamId,
      actorIsTeamLead: dbActor.isTeamLead,
      requester: {
        id: request.user.id,
        supervisorId: request.user.supervisorId,
        teamId: request.user.teamId,
      },
    }),
  );

  const slotsByRequest = new Map<string, Awaited<ReturnType<typeof leaveSlotSnapshotsForDates>>>();
  for (const request of visible) {
    slotsByRequest.set(request.id, await leaveSlotSnapshotsForDates(request.dates));
  }

  const actionable = visible.filter((request) =>
    (ACTIONABLE as readonly string[]).includes(request.status),
  ).length;
  const waitlisted = visible.filter((request) => request.status === "WAITLISTED").length;

  return (
    <>
      <PageHeader
        title="Leave queue"
        description="Agent VL is approved by Scheduling / WFM only. Supervisors, team leads, and managers can view their people’s requests. Staff (non-agent) leave can use Ops when configured."
      />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <StatCard label="In view" value={visible.length} hint={`Filter: ${status}`} />
        <StatCard label="Needs decision" value={actionable} hint="Open steps" />
        <StatCard label="Waitlisted" value={waitlisted} hint="No open slots" />
      </div>
      <Panel className="mb-6">
        <ClientFilterForm className="flex flex-wrap gap-3">
          <TextSelect key={`status-${status}`} name="status" defaultValue={status}>
            <option value="OPEN">Open (all steps)</option>
            <option value="AWAITING_SUPERVISOR">Awaiting Supervisor</option>
            <option value="AWAITING_OPS">Awaiting Ops</option>
            <option value="AWAITING_SCHEDULER">Awaiting Scheduler</option>
            <option value="AWAITING_DIRECTOR">Awaiting Director+</option>
            <option value="PENDING">Pending (legacy)</option>
            <option value="WAITLISTED">Waitlisted</option>
            <option value="APPROVED">Approved</option>
            <option value="REJECTED">Rejected</option>
            <option value="ALL">All</option>
          </TextSelect>
          <TextSelect key={`lob-${params.lobId ?? ""}`} name="lobId" defaultValue={params.lobId ?? ""}>
            <option value="">All my LOBs</option>
            {lobs.map((lob) => (
              <option key={lob.id} value={lob.id}>
                {lob.code}
              </option>
            ))}
          </TextSelect>
          <PrimaryButton type="submit" pendingLabel="Filtering…">
            Filter
          </PrimaryButton>
        </ClientFilterForm>
      </Panel>
      {visible.length === 0 ? (
        <EmptyState title="Queue is clear" body="No leave requests match this filter." />
      ) : (
        <Panel>
          <DataTable
            headers={["Requester", "LOB", "Days & availability", "Status", "Decide"]}
            rows={visible.map((request) => {
              const open = (ACTIONABLE as readonly string[]).includes(request.status);
              const isAgentRequest = request.user.role === "AGENT";
              const supervisorGate =
                request.status !== "AWAITING_SUPERVISOR" ||
                request.user.supervisorId === actor.id ||
                isDirectorPlus(actor.role) ||
                actor.role === "ADMIN";
              const mayDecide =
                open &&
                supervisorGate &&
                canDecideLeave(actor.role, hierarchy, request.status, request.user.role);
              const viewOnlyAgent =
                isAgentRequest && isOpsRole(actor.role) && !canApproveAgentLeave(actor.role);
              const slots = slotsByRequest.get(request.id) ?? [];
              const needsOverride = slots.some((slot) => slot.needsOverride);
              const waitingLabel =
                request.status === "AWAITING_SUPERVISOR"
                  ? "Waiting for Supervisor"
                  : request.status === "AWAITING_OPS"
                    ? "Waiting for Ops"
                    : request.status === "AWAITING_DIRECTOR"
                      ? "Waiting for Director+"
                      : request.status === "AWAITING_SCHEDULER" || request.status === "PENDING"
                        ? "Waiting for Scheduling / WFM"
                        : "Waiting";

              return [
                <div key={request.id}>
                  <div className="font-semibold text-navy">{request.user.name}</div>
                  <div className="font-mono text-xs text-muted">{request.user.employeeId}</div>
                  <div className="mt-0.5 text-[0.65rem] font-semibold tracking-wide text-muted uppercase">
                    {isAgentRequest ? "Agent" : "Staff"}
                  </div>
                  {request.reason ? <p className="mt-1 text-xs text-muted">{request.reason}</p> : null}
                </div>,
                request.lob.code,
                <div key={`${request.id}-slots`} className="space-y-1.5">
                  {slots.map((slot) => (
                    <div key={`${slot.dateKey}-${slot.bucket}`} className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-medium text-navy">
                        {slot.dateKey} · {slot.bucket}
                      </span>
                      <Badge tone={toneBadge(slot.tone)}>{slot.label}</Badge>
                    </div>
                  ))}
                  {needsOverride ? (
                    <p className="text-xs font-semibold text-rose-700">Override needed (no open slots)</p>
                  ) : null}
                </div>,
                <Badge
                  key={`${request.id}-status`}
                  tone={
                    request.status === "APPROVED"
                      ? "good"
                      : request.status === "REJECTED"
                        ? "bad"
                        : request.status === "WAITLISTED" || request.status === "AWAITING_DIRECTOR"
                          ? "accent"
                          : "warn"
                  }
                >
                  {request.status}
                </Badge>,
                mayDecide ? (
                  <div key={`${request.id}-decide`} className="min-w-[220px] space-y-3">
                    <form action={decideLeaveAction} className="space-y-2">
                      <input type="hidden" name="requestId" value={request.id} />
                      <input type="hidden" name="decision" value="APPROVED" />
                      <Field label="Note">
                        <TextInput name="decisionNote" required defaultValue="Coverage confirmed." />
                      </Field>
                      {needsOverride || request.status === "WAITLISTED" ? (
                        <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-2">
                          <label className="flex items-start gap-2 text-xs text-amber-950">
                            <input type="checkbox" name="needsOverride" value="1" className="mt-0.5" />
                            <span>Override — approve even though this day/bucket is full</span>
                          </label>
                          <TextInput name="overrideReason" placeholder="Override reason (required if checked)" />
                        </div>
                      ) : null}
                      <PrimaryButton type="submit" pendingLabel="Approving…">
                        {request.status === "AWAITING_SUPERVISOR"
                          ? "Supervisor approve → next"
                          : request.status === "AWAITING_OPS"
                            ? "Ops approve → Scheduler"
                            : request.status === "AWAITING_DIRECTOR"
                              ? "Director+ clear → Scheduler"
                              : "Approve"}
                      </PrimaryButton>
                    </form>
                    <form action={decideLeaveAction} className="space-y-2">
                      <input type="hidden" name="requestId" value={request.id} />
                      <input type="hidden" name="decision" value="REJECTED" />
                      <Field label="Reject note">
                        <TextInput name="decisionNote" required defaultValue="Coverage is tight." />
                      </Field>
                      <SecondaryButton type="submit" pendingLabel="Rejecting…">
                        Reject
                      </SecondaryButton>
                    </form>
                    {canEscalate &&
                    (request.status === "AWAITING_SCHEDULER" || request.status === "PENDING") ? (
                      <form action={escalateLeaveToDirectorAction} className="space-y-2 border-t border-line pt-2">
                        <input type="hidden" name="requestId" value={request.id} />
                        <Field label="Send to Director+">
                          <TextInput
                            name="decisionNote"
                            required
                            placeholder="Why Director+ must review"
                          />
                        </Field>
                        <SecondaryButton type="submit" pendingLabel="Sending…">
                          Escalate to Director+
                        </SecondaryButton>
                      </form>
                    ) : null}
                  </div>
                ) : viewOnlyAgent ? (
                  <p className="text-xs font-medium text-muted">
                    View only — agent VL is approved by Scheduling / WFM.
                  </p>
                ) : open ? (
                  waitingLabel
                ) : (
                  request.decisionNote ?? "—"
                ),
              ];
            })}
          />
        </Panel>
      )}
    </>
  );
}
