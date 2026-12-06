import { upsertBucketRuleAction } from "@/app/actions/admin";
import { requirePermission } from "@/lib/auth/guard";
import { prisma } from "@/lib/db/prisma";
import { DataTable, Field, PageHeader, Panel, PrimaryButton, TextInput, TextSelect } from "@/components/ui";

function minutesLabel(value: number) {
  const hours = Math.floor(value / 60)
    .toString()
    .padStart(2, "0");
  const minutes = (value % 60).toString().padStart(2, "0");
  return `${hours}:${minutes}`;
}

export default async function BucketRulesPage() {
  const actor = await requirePermission("bucket-rule:manage");
  const [rules, lobs] = await Promise.all([
    prisma.bucketRule.findMany({
      where: { siteId: actor.siteId, active: true },
      include: { lob: true },
      orderBy: [{ bucket: "asc" }],
    }),
    prisma.lob.findMany({ where: { siteId: actor.siteId, deletedAt: null }, orderBy: { code: "asc" } }),
  ]);

  return (
    <>
      <PageHeader
        eyebrow="Site config"
        title="Bucket rules"
        description="Shift-start windows classify agents into Opener, Mid, and Closer. Coverage windows sum over/under spare."
      />
      <div className="grid gap-6 lg:grid-cols-[340px_1fr]">
        <Panel>
          <h2 className="text-lg font-bold text-navy">Replace active rule</h2>
          <form action={upsertBucketRuleAction} className="mt-4 space-y-3">
            <Field label="Bucket">
              <TextSelect name="bucket" defaultValue="OPENER">
                <option value="OPENER">OPENER</option>
                <option value="MID">MID</option>
                <option value="CLOSER">CLOSER</option>
              </TextSelect>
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
            <Field label="Shift start from (minute)">
              <TextInput name="shiftStartFromMinute" type="number" defaultValue={0} required />
            </Field>
            <Field label="Shift start to (minute)">
              <TextInput name="shiftStartToMinute" type="number" defaultValue={480} required />
            </Field>
            <Field label="Coverage start (minute)">
              <TextInput name="coverageStartMinute" type="number" defaultValue={0} required />
            </Field>
            <Field label="Coverage end (minute)">
              <TextInput name="coverageEndMinute" type="number" defaultValue={480} required />
            </Field>
            <PrimaryButton type="submit" pendingLabel="Saving…">
              Save rule
            </PrimaryButton>
          </form>
        </Panel>
        <Panel>
          <DataTable
            headers={["Bucket", "Shift start", "Coverage", "Scope"]}
            rows={rules.map((rule) => [
              rule.bucket,
              `${minutesLabel(rule.shiftStartFromMinute)}–${minutesLabel(rule.shiftStartToMinute)}`,
              `${minutesLabel(rule.coverageStartMinute)}–${minutesLabel(rule.coverageEndMinute)}`,
              rule.lob?.code ?? "Site-wide",
            ])}
          />
        </Panel>
      </div>
    </>
  );
}
