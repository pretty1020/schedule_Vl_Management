import { requestScheduleChangeAction } from "@/app/actions/schedule-changes";
import { requireUser } from "@/lib/auth/guard";
import { prisma } from "@/lib/db/prisma";
import { getApprovalHierarchy } from "@/lib/settings/approval";
import { calendarDateKey, formatInSiteZone, DEFAULT_TIMEZONE } from "@/lib/time/timezone";
import {
  Badge,
  DataTable,
  EmptyState,
  Field,
  PageHeader,
  Panel,
  PrimaryButton,
  TextInput,
  TextSelect,
} from "@/components/ui";

export default async function ScheduleChangesPage() {
  const user = await requireUser();
  const hierarchy = await getApprovalHierarchy(user.siteId);
  const windowStart = new Date(Date.UTC(2026, 11, 1));
  const windowEnd = new Date(Date.UTC(2026, 11, 30));

  const myShifts = await prisma.shiftAssignment.findMany({
    where: {
      userId: user.id,
      voidedAt: null,
      date: { gte: windowStart, lte: windowEnd },
      shiftType: { in: ["WORK", "RDO"] },
    },
    orderBy: { date: "asc" },
    take: 40,
  });

  const requests = await prisma.scheduleChangeRequest.findMany({
    where: { requesterId: user.id },
    include: { assignment: true },
    orderBy: { createdAt: "desc" },
    take: 30,
  });

  return (
    <>
      <PageHeader
        title="Change my shift"
        description={
          hierarchy.scheduleChange.requireOps
            ? "Ops reviews first, then Scheduler. You’ll get a notification."
            : "Scheduler reviews staffing impact, then applies the change."
        }
      />
      <div className="grid gap-6 lg:grid-cols-[380px_1fr]">
        <Panel>
          <h2 className="text-lg font-bold text-navy">Request a change</h2>
          {myShifts.length === 0 ? (
            <p className="mt-3 text-sm text-muted">No demo shifts available in December 2026.</p>
          ) : (
            <form action={requestScheduleChangeAction} className="mt-4 space-y-3">
              <Field label="Current shift">
                <TextSelect name="assignmentId" required defaultValue={myShifts[0]?.id}>
                  {myShifts.map((shift) => (
                    <option key={shift.id} value={shift.id}>
                      {calendarDateKey(shift.date)} · {shift.shiftType} · {shift.bucket}
                      {shift.shiftStart
                        ? ` · ${formatInSiteZone(shift.shiftStart, DEFAULT_TIMEZONE, "HH:mm")}`
                        : ""}
                    </option>
                  ))}
                </TextSelect>
              </Field>
              <Field label="Proposed type">
                <TextSelect name="proposedType" defaultValue="WORK">
                  <option value="WORK">WORK</option>
                  <option value="RDO">RDO</option>
                  <option value="LEAVE">LEAVE</option>
                  <option value="HOLIDAY">HOLIDAY</option>
                </TextSelect>
              </Field>
              <Field label="Proposed bucket">
                <TextSelect name="proposedBucket" defaultValue="MID">
                  <option value="OPENER">OPENER</option>
                  <option value="MID">MID</option>
                  <option value="CLOSER">CLOSER</option>
                  <option value="NONE">NONE</option>
                </TextSelect>
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Start (HH:mm)">
                  <TextInput name="proposedStart" placeholder="10:00" defaultValue="10:00" />
                </Field>
                <Field label="End (HH:mm)">
                  <TextInput name="proposedEnd" placeholder="19:00" defaultValue="19:00" />
                </Field>
              </div>
              <Field label="Reason">
                <TextInput name="reason" required placeholder="Why does this need to change?" />
              </Field>
              <PrimaryButton type="submit" pendingLabel="Submitting…">
                Submit request
              </PrimaryButton>
            </form>
          )}
        </Panel>
        <Panel>
          <h2 className="mb-4 text-lg font-bold text-navy">My requests</h2>
          {requests.length === 0 ? (
            <EmptyState title="No schedule changes yet" body="Submitted requests show status here." />
          ) : (
            <DataTable
              headers={["Date", "Proposed", "Status", "Note"]}
              rows={requests.map((row) => [
                calendarDateKey(row.assignment.date),
                `${row.proposedType} · ${row.proposedBucket}`,
                <Badge
                  key={row.id}
                  tone={
                    row.status === "APPROVED"
                      ? "good"
                      : row.status === "REJECTED" || row.status === "CANCELLED"
                        ? "bad"
                        : "accent"
                  }
                >
                  {row.status}
                </Badge>,
                row.decisionNote ?? row.reason,
              ])}
            />
          )}
        </Panel>
      </div>
    </>
  );
}
