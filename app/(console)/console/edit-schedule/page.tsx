import { updateIndividualScheduleAction } from "@/app/actions/edit-schedule";
import { requirePermission } from "@/lib/auth/guard";
import { prisma } from "@/lib/db/prisma";
import { listAccessibleLobs } from "@/lib/scope";
import { calendarDateKey, formatInSiteZone, DEFAULT_TIMEZONE } from "@/lib/time/timezone";
import {
  ClientFilterForm,
  DataTable,
  Field,
  Flash,
  PageHeader,
  Panel,
  PrimaryButton,
  TextInput,
  TextSelect,
} from "@/components/ui";

export default async function EditSchedulePage({
  searchParams,
}: {
  searchParams: Promise<{
    status?: string;
    message?: string;
    userId?: string;
    date?: string;
    lobId?: string;
  }>;
}) {
  const actor = await requirePermission("schedule:upload");
  const params = await searchParams;
  const lobs = await listAccessibleLobs(actor.id, actor.role, actor.siteId);
  const lobId =
    params.lobId && lobs.some((lob) => lob.id === params.lobId) ? params.lobId : lobs[0]?.id;
  const dateKey =
    params.date && /^\d{4}-\d{2}-\d{2}$/.test(params.date) ? params.date : "2026-12-10";
  const [y, m, d] = dateKey.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));

  const agents = lobId
    ? await prisma.user.findMany({
        where: {
          siteId: actor.siteId,
          lobId,
          role: "AGENT",
          status: "ACTIVE",
          deletedAt: null,
        },
        orderBy: { employeeId: "asc" },
        select: { id: true, name: true, employeeId: true },
        take: 200,
      })
    : [];

  const userId =
    params.userId && agents.some((agent) => agent.id === params.userId)
      ? params.userId
      : agents[0]?.id;

  const existing = userId
    ? await prisma.shiftAssignment.findFirst({
        where: { userId, date, voidedAt: null },
      })
    : null;

  const weekStart = new Date(Date.UTC(y, m - 1, d - ((date.getUTCDay() + 6) % 7)));
  const weekEnd = new Date(
    Date.UTC(weekStart.getUTCFullYear(), weekStart.getUTCMonth(), weekStart.getUTCDate() + 6),
  );
  const weekShifts = userId
    ? await prisma.shiftAssignment.findMany({
        where: {
          userId,
          voidedAt: null,
          date: { gte: weekStart, lte: weekEnd },
        },
        orderBy: { date: "asc" },
      })
    : [];

  return (
    <>
      <PageHeader
        title="Edit schedule"
        description="Change one agent’s day. They and their team lead get a notification. Weekly staffing updates automatically."
      />
      {params.message ? (
        <Flash message={`${params.status === "error" ? "Error: " : ""}${params.message}`} />
      ) : null}

      <Panel className="mb-6">
        <ClientFilterForm className="flex flex-wrap items-end gap-3">
          <Field label="LOB">
            <TextSelect key={`lob-${lobId ?? ""}`} name="lobId" defaultValue={lobId ?? ""}>
              {lobs.map((lob) => (
                <option key={lob.id} value={lob.id}>
                  {lob.code}
                </option>
              ))}
            </TextSelect>
          </Field>
          <Field label="Agent">
            <TextSelect key={`pick-${userId ?? ""}`} name="userId" defaultValue={userId ?? ""}>
              {agents.map((agent) => (
                <option key={agent.id} value={agent.id}>
                  {agent.employeeId} · {agent.name}
                </option>
              ))}
            </TextSelect>
          </Field>
          <Field label="Date">
            <TextInput name="date" type="date" defaultValue={dateKey} />
          </Field>
          <PrimaryButton type="submit" pendingLabel="Loading…">
            Load
          </PrimaryButton>
        </ClientFilterForm>
      </Panel>

      <div className="grid gap-6 lg:grid-cols-[360px_1fr]">
        <Panel>
          <h2 className="text-lg font-bold text-navy">Update shift</h2>
          {!userId ? (
            <p className="mt-3 text-sm text-muted">Pick an agent above.</p>
          ) : (
            <form action={updateIndividualScheduleAction} className="mt-4 space-y-3">
              {existing ? <input type="hidden" name="assignmentId" value={existing.id} /> : null}
              <input type="hidden" name="userId" value={userId} />
              <input type="hidden" name="date" value={dateKey} />
              <Field label="Type">
                <TextSelect
                  key={`type-${existing?.id ?? "new"}-${existing?.shiftType ?? "WORK"}`}
                  name="shiftType"
                  defaultValue={existing?.shiftType ?? "WORK"}
                >
                  <option value="WORK">WORK</option>
                  <option value="RDO">RDO</option>
                  <option value="HOLIDAY">HOLIDAY</option>
                  <option value="LEAVE">LEAVE</option>
                </TextSelect>
              </Field>
              <Field label="Bucket">
                <TextSelect
                  key={`bucket-${existing?.id ?? "new"}-${existing?.bucket ?? "MID"}`}
                  name="bucket"
                  defaultValue={
                    existing?.bucket && existing.bucket !== "NONE" ? existing.bucket : "MID"
                  }
                >
                  <option value="OPENER">OPENER</option>
                  <option value="MID">MID</option>
                  <option value="CLOSER">CLOSER</option>
                  <option value="NONE">NONE</option>
                </TextSelect>
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Start">
                  <TextInput
                    name="start"
                    type="time"
                    defaultValue={
                      existing?.shiftStart
                        ? formatInSiteZone(existing.shiftStart, DEFAULT_TIMEZONE, "HH:mm")
                        : "09:00"
                    }
                  />
                </Field>
                <Field label="End">
                  <TextInput
                    name="end"
                    type="time"
                    defaultValue={
                      existing?.shiftEnd
                        ? formatInSiteZone(existing.shiftEnd, DEFAULT_TIMEZONE, "HH:mm")
                        : "18:00"
                    }
                  />
                </Field>
              </div>
              <Field label="Note">
                <TextInput name="note" placeholder="Optional note" />
              </Field>
              <PrimaryButton type="submit" pendingLabel="Saving…">
                Save &amp; notify
              </PrimaryButton>
            </form>
          )}
        </Panel>

        <Panel>
          <h2 className="mb-4 text-lg font-bold text-navy">
            This week · {calendarDateKey(weekStart)} → {calendarDateKey(weekEnd)}
          </h2>
          <DataTable
            headers={["Date", "Type", "Bucket", "Start", "End"]}
            rows={weekShifts.map((shift) => [
              calendarDateKey(shift.date),
              shift.shiftType,
              shift.bucket,
              shift.shiftStart ? formatInSiteZone(shift.shiftStart, DEFAULT_TIMEZONE, "HH:mm") : "—",
              shift.shiftEnd ? formatInSiteZone(shift.shiftEnd, DEFAULT_TIMEZONE, "HH:mm") : "—",
            ])}
          />
        </Panel>
      </div>
    </>
  );
}
