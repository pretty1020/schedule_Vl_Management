import { createHolidayAction, softDeleteHolidayAction } from "@/app/actions/admin";
import { requirePermission } from "@/lib/auth/guard";
import { prisma } from "@/lib/db/prisma";
import { calendarDateKey } from "@/lib/time/timezone";
import {
  DataTable,
  Field,
  PageHeader,
  Panel,
  PrimaryButton,
  SecondaryButton,
  TextInput,
  TextSelect,
} from "@/components/ui";

export default async function HolidaysPage() {
  const actor = await requirePermission("holiday:manage");
  const [rows, lobs] = await Promise.all([
    prisma.holiday.findMany({
      where: { siteId: actor.siteId, deletedAt: null },
      include: { lob: true },
      orderBy: { date: "asc" },
    }),
    prisma.lob.findMany({ where: { siteId: actor.siteId, deletedAt: null }, orderBy: { code: "asc" } }),
  ]);

  return (
    <>
      <PageHeader
        eyebrow="Site config"
        title="Holidays"
        description="Site holidays used for schedule classification and agent calendars. Scope site-wide or to a single LOB."
      />
      <div className="grid gap-6 lg:grid-cols-[320px_1fr]">
        <Panel>
          <h2 className="mb-4 text-lg font-bold text-navy">Add holiday</h2>
          <form action={createHolidayAction} className="space-y-3">
            <Field label="Date">
              <TextInput name="date" type="date" required />
            </Field>
            <Field label="Name">
              <TextInput name="name" required />
            </Field>
            <Field label="LOB scope">
              <TextSelect name="lobId" defaultValue="">
                <option value="">Site-wide</option>
                {lobs.map((lob) => (
                  <option key={lob.id} value={lob.id}>
                    {lob.code}
                  </option>
                ))}
              </TextSelect>
            </Field>
            <PrimaryButton type="submit" pendingLabel="Saving…">
              Add holiday
            </PrimaryButton>
          </form>
        </Panel>
        <Panel>
          <DataTable
            headers={["Date", "Name", "Scope", ""]}
            rows={rows.map((row) => [
              calendarDateKey(row.date),
              row.name,
              row.lob?.code ?? "Site-wide",
              <form key={row.id} action={softDeleteHolidayAction}>
                <input type="hidden" name="id" value={row.id} />
                <SecondaryButton type="submit" pendingLabel="Removing…">
                  Remove
                </SecondaryButton>
              </form>,
            ])}
          />
        </Panel>
      </div>
    </>
  );
}
