import {
  decideSwapAction,
  escalateSwapToDirectorAction,
  respondSwapAction,
} from "@/app/actions/swaps";
import { SwapRequestForm } from "@/components/swap-request-form";
import { requireUser } from "@/lib/auth/guard";
import { hasPermission } from "@/lib/auth/permissions";
import { prisma } from "@/lib/db/prisma";
import {
  canActOnApprovalStep,
  canEscalateWorkflowToDirector,
  getApprovalHierarchy,
} from "@/lib/settings/approval";
import { getSwapTeamScope } from "@/lib/settings/swap";
import { calendarDateKey, formatInSiteZone, DEFAULT_TIMEZONE } from "@/lib/time/timezone";
import {
  Badge,
  DataTable,
  EmptyState,
  Field,
  PageHeader,
  Panel,
  PrimaryButton,
  SecondaryButton,
  TextInput,
} from "@/components/ui";

function shiftLabel(shift: {
  date: Date;
  shiftType: string;
  bucket: string;
  shiftStart: Date | null;
}) {
  const time = shift.shiftStart
    ? formatInSiteZone(shift.shiftStart, DEFAULT_TIMEZONE, "HH:mm")
    : "—";
  return `${calendarDateKey(shift.date)} · ${shift.shiftType} · ${shift.bucket} · ${time}`;
}

function statusTone(status: string) {
  if (status === "APPROVED") return "good" as const;
  if (status === "REJECTED" || status === "CANCELLED" || status === "EXPIRED") return "bad" as const;
  if (status === "AWAITING_OPS" || status === "AWAITING_SCHEDULER" || status === "AWAITING_DIRECTOR") {
    return "accent" as const;
  }
  return "warn" as const;
}

export default async function SwapsPage() {
  const user = await requireUser();
  const canDecide = hasPermission(user.role, "swap:decide");
  const canEscalate =
    canEscalateWorkflowToDirector(user.role) && hasPermission(user.role, "leave:escalate");
  const windowStart = new Date(Date.UTC(2026, 11, 1));
  const windowEnd = new Date(Date.UTC(2026, 11, 30));
  const teamScope = await getSwapTeamScope(user.siteId);
  const hierarchy = await getApprovalHierarchy(user.siteId);

  const me = await prisma.user.findUnique({
    where: { id: user.id },
    select: { lobId: true, teamId: true },
  });
  const myShifts = await prisma.shiftAssignment.findMany({
    where: {
      userId: user.id,
      voidedAt: null,
      date: { gte: windowStart, lte: windowEnd },
    },
    orderBy: { date: "asc" },
    take: 40,
  });
  const teammates = await prisma.user.findMany({
    where: {
      siteId: user.siteId,
      role: "AGENT",
      status: "ACTIVE",
      deletedAt: null,
      id: { not: user.id },
      ...(me?.lobId ? { lobId: me.lobId } : {}),
      ...(teamScope === "SAME_TEAM" && me?.teamId ? { teamId: me.teamId } : {}),
    },
    select: { id: true, name: true, employeeId: true, teamId: true },
    orderBy: { employeeId: "asc" },
    take: 60,
  });
  const counterpartShifts = await prisma.shiftAssignment.findMany({
    where: {
      userId: { in: teammates.map((mate) => mate.id) },
      voidedAt: null,
      date: { gte: windowStart, lte: windowEnd },
    },
    orderBy: { date: "asc" },
    take: 240,
  });
  const swaps = await prisma.shiftSwapRequest.findMany({
    where: canDecide
      ? { siteId: user.siteId }
      : { OR: [{ requesterId: user.id }, { counterpartId: user.id }] },
    include: {
      requester: { select: { name: true, employeeId: true } },
      counterpart: { select: { name: true, employeeId: true } },
      requesterAssignment: true,
      counterpartAssignment: true,
    },
    orderBy: { createdAt: "desc" },
    take: 40,
  });

  return (
    <>
      <PageHeader
        eyebrow="Workspace"
        title="Shift swaps"
        description={`Flow: request → counterpart accepts${
          hierarchy.swap.requireOps ? " → Operations" : ""
        } → Scheduling final. Team rule: ${
          teamScope === "SAME_TEAM" ? "same team only" : "any team in the LOB"
        }.`}
      />
      <div className="grid gap-6 lg:grid-cols-[360px_1fr]">
        <Panel>
          <h2 className="text-lg font-bold text-navy">Request swap</h2>
          {myShifts.length === 0 || teammates.length === 0 ? (
            <p className="mt-3 text-sm text-muted">
              Need at least one of your shifts and one eligible teammate in the December demo window.
            </p>
          ) : (
            <SwapRequestForm
              teamScope={teamScope}
              myShifts={myShifts.map((shift) => ({
                id: shift.id,
                userId: shift.userId,
                label: shiftLabel(shift),
              }))}
              teammates={teammates.map((mate) => ({
                id: mate.id,
                label: `${mate.employeeId} · ${mate.name}`,
              }))}
              counterpartShifts={counterpartShifts.map((shift) => ({
                id: shift.id,
                userId: shift.userId,
                label: shiftLabel(shift),
              }))}
            />
          )}
        </Panel>
        <Panel>
          <h2 className="mb-4 text-lg font-bold text-navy">
            {canDecide ? "Site swap queue" : "My swap requests"}
          </h2>
          {swaps.length === 0 ? (
            <EmptyState title="No swaps yet" body="Submitted swaps will show status and decision notes here." />
          ) : (
            <DataTable
              headers={["Pair", "Dates", "Status", ""]}
              rows={swaps.map((swap) => [
                `${swap.requester.employeeId} ↔ ${swap.counterpart.employeeId}`,
                `${calendarDateKey(swap.requesterAssignment.date)} / ${calendarDateKey(swap.counterpartAssignment.date)}`,
                <Badge key={swap.id} tone={statusTone(swap.status)}>
                  {swap.status}
                </Badge>,
                swap.counterpartId === user.id && swap.status === "PENDING" ? (
                  <form key={`${swap.id}-respond`} action={respondSwapAction} className="space-y-2">
                    <input type="hidden" name="swapId" value={swap.id} />
                    <Field label="Note">
                      <TextInput name="note" placeholder="Optional" />
                    </Field>
                    <div className="flex flex-wrap gap-2">
                      <PrimaryButton type="submit" name="response" value="ACCEPTED" pendingLabel="Accepting…">
                        Accept
                      </PrimaryButton>
                      <SecondaryButton type="submit" name="response" value="DECLINED" pendingLabel="Declining…">
                        Decline
                      </SecondaryButton>
                    </div>
                  </form>
                ) : canDecide && canActOnApprovalStep(user.role, hierarchy.swap, swap.status) ? (
                  <div key={`${swap.id}-actions`} className="space-y-3">
                    <form action={decideSwapAction} className="space-y-2">
                      <input type="hidden" name="swapId" value={swap.id} />
                      <Field label="Decision note">
                        <TextInput name="decisionNote" placeholder="Required note" required />
                      </Field>
                      <div className="flex flex-wrap gap-2">
                        <PrimaryButton type="submit" name="decision" value="APPROVED" pendingLabel="Approving…">
                          {swap.status === "AWAITING_OPS" && hierarchy.swap.finalApprover === "SCHEDULER"
                            ? "Send to Scheduling"
                            : swap.status === "AWAITING_DIRECTOR"
                              ? "Director+ clear → Scheduler"
                              : "Final approve"}
                        </PrimaryButton>
                        <SecondaryButton type="submit" name="decision" value="REJECTED" pendingLabel="Rejecting…">
                          Reject
                        </SecondaryButton>
                      </div>
                    </form>
                    {canEscalate && swap.status === "AWAITING_SCHEDULER" ? (
                      <form action={escalateSwapToDirectorAction} className="space-y-2 border-t border-line pt-2">
                        <input type="hidden" name="swapId" value={swap.id} />
                        <Field label="Escalate to Director+">
                          <TextInput
                            name="decisionNote"
                            required
                            placeholder="Tight staffing / special consideration"
                          />
                        </Field>
                        <SecondaryButton type="submit" pendingLabel="Sending…">
                          Escalate to Director+
                        </SecondaryButton>
                      </form>
                    ) : null}
                  </div>
                ) : swap.status === "PENDING" ? (
                  "Waiting for counterpart"
                ) : swap.status === "AWAITING_OPS" ? (
                  "Waiting for Operations"
                ) : swap.status === "AWAITING_DIRECTOR" ? (
                  "Waiting for Director+"
                ) : swap.status === "AWAITING_SCHEDULER" ? (
                  `Waiting for ${hierarchy.swap.finalApprover === "OPS_LEADER" ? "Operations" : "Scheduling"}`
                ) : (
                  swap.decisionNote ?? "—"
                ),
              ])}
            />
          )}
        </Panel>
      </div>
    </>
  );
}
