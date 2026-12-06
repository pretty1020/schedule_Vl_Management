import { createLeaveTypeAction } from "@/app/actions/admin";
import { requirePermission } from "@/lib/auth/guard";
import { prisma } from "@/lib/db/prisma";
import { Badge, DataTable, Field, PageHeader, Panel, PrimaryButton, TextInput } from "@/components/ui";

export default async function LeaveTypesPage() {
  const actor = await requirePermission("policy:manage");
  const types = await prisma.leaveType.findMany({
    where: { siteId: actor.siteId },
    include: { policies: { where: { active: true }, take: 1 } },
    orderBy: { code: "asc" },
  });

  return (
    <>
      <PageHeader
        eyebrow="Admin"
        title="Leave types"
        description="VL uses daily allocation. Other types can skip the planner."
      />
      <div className="grid gap-6 lg:grid-cols-[320px_1fr]">
        <Panel>
          <h2 className="text-lg font-semibold">Add leave type</h2>
          <form action={createLeaveTypeAction} className="mt-4 space-y-3">
            <Field label="Code">
              <TextInput name="code" required />
            </Field>
            <Field label="Name">
              <TextInput name="name" required />
            </Field>
            <Field label="Color">
              <TextInput name="color" placeholder="#9a4d12" />
            </Field>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="requiresAllocation" />
              Requires VL allocation
            </label>
            <PrimaryButton type="submit" pendingLabel="Creating…">
              Create
            </PrimaryButton>
          </form>
        </Panel>
        <Panel>
          <DataTable
            headers={["Code", "Name", "Allocation", "Policy"]}
            rows={types.map((type) => [
              <span key={type.id} className="font-mono font-medium" style={{ color: type.color ?? undefined }}>
                {type.code}
              </span>,
              type.name,
              <Badge key={`${type.id}-alloc`} tone={type.requiresAllocation ? "accent" : "neutral"}>
                {type.requiresAllocation ? "Allocated" : "Open"}
              </Badge>,
              type.policies[0]
                ? `notice ${type.policies[0].minNoticeDays}d · waitlist ${type.policies[0].waitlistEnabled ? "on" : "off"}`
                : "No active policy",
            ])}
          />
        </Panel>
      </div>
    </>
  );
}
