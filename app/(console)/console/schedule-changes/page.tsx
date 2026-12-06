import Link from "next/link";
import {
  decideScheduleChangeAction,
  escalateScheduleChangeToDirectorAction,
} from "@/app/actions/schedule-changes";
import { OuWeekCompareView } from "@/components/ou-week-compare";
import { requireUser } from "@/lib/auth/guard";
import { hasPermission } from "@/lib/auth/permissions";
import { prisma } from "@/lib/db/prisma";
import {
  canActOnApprovalStep,
  canEscalateWorkflowToDirector,
  getApprovalHierarchy,
} from "@/lib/settings/approval";
import { compareOuWeek, previewScheduleChangeOuWeek } from "@/lib/staffing/ou-summary";
import { calendarDateKey, formatInSiteZone, DEFAULT_TIMEZONE } from "@/lib/time/timezone";
import {
  Badge,
  EmptyState,
  Field,
  PageHeader,
  Panel,
  PrimaryButton,
  SecondaryButton,
  TextInput,
} from "@/components/ui";

export default async function ConsoleScheduleChangesPage({
  searchParams,
}: {
  searchParams: Promise<{ focus?: string }>;
}) {
  const user = await requireUser();
  const { focus } = await searchParams;
  const hierarchy = await getApprovalHierarchy(user.siteId);
  const canReview =
    hasPermission(user.role, "leave:decide") ||
    hasPermission(user.role, "schedule:upload") ||
    hasPermission(user.role, "leave:director");
  const canEscalate =
    canEscalateWorkflowToDirector(user.role) && hasPermission(user.role, "leave:escalate");

  if (!canReview) {
    return <EmptyState title="No access" body="Only Operations and Scheduling can review changes." />;
  }

  const requests = await prisma.scheduleChangeRequest.findMany({
    where: {
      siteId: user.siteId,
      status: {
        in: ["AWAITING_OPS", "AWAITING_SCHEDULER", "AWAITING_DIRECTOR", "APPROVED", "REJECTED"],
      },
    },
    include: {
      requester: { select: { name: true, employeeId: true } },
      assignment: true,
    },
    orderBy: { createdAt: "desc" },
    take: 30,
  });

  const selected = requests.find((row) => row.id === focus) ?? null;
  const preview = selected
    ? selected.status === "AWAITING_OPS" ||
      selected.status === "AWAITING_SCHEDULER" ||
      selected.status === "AWAITING_DIRECTOR"
      ? await previewScheduleChangeOuWeek({
          siteId: selected.siteId,
          lobId: selected.lobId,
          focusDate: selected.assignment.date,
          assignmentId: selected.assignmentId,
          proposed: {
            shiftType: selected.proposedType,
            bucket: selected.proposedBucket,
            shiftStart: selected.proposedStart,
            shiftEnd: selected.proposedEnd,
          },
        })
      : await compareOuWeek({
          siteId: selected.siteId,
          lobId: selected.lobId,
          focusDate: selected.assignment.date,
        })
    : null;

  return (
    <>
      <PageHeader
        title="Schedule changes"
        description="Open a request to see before/after staffing. Approve to apply and refresh weekly over/under."
      />
      {requests.length === 0 ? (
        <EmptyState title="Nothing to review" body="Agent schedule change requests show up here." />
      ) : (
        <div className="grid gap-6 lg:grid-cols-[minmax(280px,340px)_1fr]">
          <div className="space-y-2">
            {requests.map((row) => {
              const active = selected?.id === row.id;
              const when = calendarDateKey(row.assignment.date);
              return (
                <Link
                  key={row.id}
                  href={`/console/schedule-changes?focus=${row.id}`}
                  className={`block rounded-2xl border px-4 py-3 transition ${
                    active
                      ? "border-sky bg-[color-mix(in_srgb,var(--sky)_10%,white)] shadow-[var(--shadow-sm)]"
                      : "border-line bg-card hover:border-sky/50"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-navy">{row.requester.name}</p>
                      <p className="text-xs text-muted">
                        {row.requester.employeeId} · {when}
                      </p>
                    </div>
                    <Badge
                      tone={
                        row.status === "APPROVED" ? "good" : row.status === "REJECTED" ? "bad" : "warn"
                      }
                    >
                      {row.status === "AWAITING_OPS"
                        ? "Ops"
                        : row.status === "AWAITING_SCHEDULER"
                          ? "Scheduler"
                          : row.status === "APPROVED"
                            ? "Done"
                            : "No"}
                    </Badge>
                  </div>
                  <p className="mt-2 text-xs text-muted line-clamp-2">{row.reason}</p>
                </Link>
              );
            })}
          </div>

          <Panel>
            {!selected ? (
              <EmptyState title="Select a request" body="Click a card on the left to review staffing impact." />
            ) : (
              <>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold tracking-[0.12em] text-sky uppercase">
                      {selected.requester.employeeId} · {calendarDateKey(selected.assignment.date)}
                    </p>
                    <h2 className="mt-1 text-xl font-bold text-navy">
                      {selected.assignment.shiftType}
                      {selected.assignment.shiftStart
                        ? ` ${formatInSiteZone(selected.assignment.shiftStart, DEFAULT_TIMEZONE, "HH:mm")}`
                        : ""}
                      {" → "}
                      {selected.proposedType}
                      {selected.proposedStart
                        ? ` ${formatInSiteZone(selected.proposedStart, DEFAULT_TIMEZONE, "HH:mm")}`
                        : ""}
                    </h2>
                    <p className="mt-1 text-sm text-muted">{selected.reason}</p>
                  </div>
                  <Badge
                    tone={
                      selected.status === "APPROVED"
                        ? "good"
                        : selected.status === "REJECTED"
                          ? "bad"
                          : "accent"
                    }
                  >
                    {selected.status}
                  </Badge>
                </div>

                {preview ? <OuWeekCompareView week={preview} /> : null}

                {canActOnApprovalStep(user.role, hierarchy.scheduleChange, selected.status) ? (
                  <div className="mt-5 space-y-4 border-t border-line pt-4">
                    <form action={decideScheduleChangeAction} className="space-y-3">
                      <input type="hidden" name="requestId" value={selected.id} />
                      <Field label="Note">
                        <TextInput name="decisionNote" required defaultValue="Looks good." />
                      </Field>
                      <div className="flex flex-wrap gap-2">
                        <PrimaryButton type="submit" name="decision" value="APPROVED" pendingLabel="Saving…">
                          {selected.status === "AWAITING_OPS" &&
                          hierarchy.scheduleChange.finalApprover === "SCHEDULER"
                            ? "Send to Scheduler"
                            : selected.status === "AWAITING_DIRECTOR"
                              ? "Director+ clear → Scheduler"
                              : "Approve"}
                        </PrimaryButton>
                        <SecondaryButton type="submit" name="decision" value="REJECTED" pendingLabel="Saving…">
                          Reject
                        </SecondaryButton>
                      </div>
                    </form>
                    {canEscalate && selected.status === "AWAITING_SCHEDULER" ? (
                      <form action={escalateScheduleChangeToDirectorAction} className="space-y-3 border-t border-line pt-3">
                        <input type="hidden" name="requestId" value={selected.id} />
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
                ) : selected.decisionNote ? (
                  <p className="mt-4 text-sm text-muted">{selected.decisionNote}</p>
                ) : (
                  <p className="mt-4 text-sm text-muted">
                    Waiting for{" "}
                    {selected.status === "AWAITING_OPS"
                      ? "Operations"
                      : selected.status === "AWAITING_DIRECTOR"
                        ? "Director+"
                        : hierarchy.scheduleChange.finalApprover === "OPS_LEADER"
                          ? "Operations"
                          : "Scheduling"}
                    .
                  </p>
                )}
              </>
            )}
          </Panel>
        </div>
      )}
    </>
  );
}
