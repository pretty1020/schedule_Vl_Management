import { createOrgUnitAction } from "@/app/actions/admin";
import { requirePermission } from "@/lib/auth/guard";
import { prisma } from "@/lib/db/prisma";
import { DataTable, Field, PageHeader, Panel, PrimaryButton, TextInput, TextSelect } from "@/components/ui";

export default async function OrgPage() {
  const actor = await requirePermission("org:manage");
  const site = await prisma.site.findUniqueOrThrow({ where: { id: actor.siteId } });
  const lobs = await prisma.lob.findMany({
    where: { siteId: actor.siteId, deletedAt: null },
    include: { teams: { where: { deletedAt: null }, orderBy: { code: "asc" } } },
    orderBy: { code: "asc" },
  });

  return (
    <>
      <PageHeader
        eyebrow="Admin"
        title="Organization"
        description={`${site.name} (${site.code}) · timezone ${site.timezone}`}
      />
      <div className="grid gap-6 lg:grid-cols-2">
        <Panel>
          <h2 className="text-lg font-semibold">Add LOB</h2>
          <form action={createOrgUnitAction} className="mt-4 space-y-3">
            <input type="hidden" name="kind" value="lob" />
            <Field label="Code">
              <TextInput name="code" required />
            </Field>
            <Field label="Name">
              <TextInput name="name" required />
            </Field>
            <PrimaryButton type="submit" pendingLabel="Creating…">
              Create LOB
            </PrimaryButton>
          </form>
        </Panel>
        <Panel>
          <h2 className="text-lg font-semibold">Add team</h2>
          <form action={createOrgUnitAction} className="mt-4 space-y-3">
            <input type="hidden" name="kind" value="team" />
            <Field label="LOB">
              <TextSelect name="lobId" required defaultValue={lobs[0]?.id}>
                {lobs.map((lob) => (
                  <option key={lob.id} value={lob.id}>
                    {lob.code}
                  </option>
                ))}
              </TextSelect>
            </Field>
            <Field label="Code">
              <TextInput name="code" required />
            </Field>
            <Field label="Name">
              <TextInput name="name" required />
            </Field>
            <PrimaryButton type="submit" pendingLabel="Creating…">
              Create team
            </PrimaryButton>
          </form>
        </Panel>
      </div>
      <Panel className="mt-6">
        <DataTable
          headers={["LOB", "Teams"]}
          rows={lobs.map((lob) => [
            <div key={lob.id}>
              <div className="font-medium">{lob.name}</div>
              <div className="font-mono text-xs text-muted">{lob.code}</div>
            </div>,
            lob.teams.map((team) => `${team.code} · ${team.name}`).join(", ") || "—",
          ])}
        />
      </Panel>
    </>
  );
}
