import { createUserAction, setUserStatusAction } from "@/app/actions/admin";
import { requirePermission } from "@/lib/auth/guard";
import { prisma } from "@/lib/db/prisma";
import {
  Badge,
  ClientFilterForm,
  DataTable,
  Field,
  PageHeader,
  Panel,
  PrimaryButton,
  TextInput,
  TextSelect,
} from "@/components/ui";
import { calendarDateKey } from "@/lib/time/timezone";

export default async function UsersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const actor = await requirePermission("user:manage");
  const { q } = await searchParams;
  const [users, lobs, teams] = await Promise.all([
    prisma.user.findMany({
      where: {
        siteId: actor.siteId,
        deletedAt: null,
        ...(q
          ? {
              OR: [
                { name: { contains: q, mode: "insensitive" } },
                { email: { contains: q.toLowerCase(), mode: "insensitive" } },
                { employeeId: { contains: q, mode: "insensitive" } },
              ],
            }
          : {}),
      },
      include: { lob: true, team: true },
      orderBy: [{ role: "asc" }, { employeeId: "asc" }],
      take: 100,
    }),
    prisma.lob.findMany({ where: { siteId: actor.siteId, deletedAt: null }, orderBy: { code: "asc" } }),
    prisma.team.findMany({ where: { siteId: actor.siteId, deletedAt: null }, orderBy: { code: "asc" } }),
  ]);

  return (
    <>
      <PageHeader
        eyebrow="Admin"
        title="Users"
        description="Create accounts, assign roles, and deactivate people who leave the floor."
      />
      <div className="grid gap-6 lg:grid-cols-[320px_1fr]">
        <Panel>
          <h2 className="text-lg font-semibold">Add user</h2>
          <form action={createUserAction} className="mt-4 space-y-3">
            <Field label="Employee ID">
              <TextInput name="employeeId" required />
            </Field>
            <Field label="Name">
              <TextInput name="name" required />
            </Field>
            <Field label="Work email">
              <TextInput name="email" type="email" required />
            </Field>
            <Field label="Role">
              <TextSelect name="role" defaultValue="AGENT">
                <option value="AGENT">Agent</option>
                <option value="OPS_TEAM_LEAD">Ops Team Lead</option>
                <option value="OPS_MANAGER">Ops Manager</option>
                <option value="OPS_LEADER">Ops Leader (legacy)</option>
                <option value="DIRECTOR">Director+</option>
                <option value="SCHEDULER">Scheduler</option>
                <option value="WFM_LEADER">WFM Leader</option>
                <option value="ADMIN">Admin</option>
              </TextSelect>
            </Field>
            <Field label="LOB">
              <TextSelect name="lobId" defaultValue="">
                <option value="">None</option>
                {lobs.map((lob) => (
                  <option key={lob.id} value={lob.id}>
                    {lob.code}
                  </option>
                ))}
              </TextSelect>
            </Field>
            <Field label="Team">
              <TextSelect name="teamId" defaultValue="">
                <option value="">None</option>
                {teams.map((team) => (
                  <option key={team.id} value={team.id}>
                    {team.code}
                  </option>
                ))}
              </TextSelect>
            </Field>
            <Field label="Temporary password" hint="Minimum 12 characters">
              <TextInput name="password" type="password" required minLength={12} />
            </Field>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="isTeamLead" />
              Team lead
            </label>
            <PrimaryButton type="submit" pendingLabel="Creating…">
              Create user
            </PrimaryButton>
          </form>
        </Panel>
        <Panel>
          <ClientFilterForm className="mb-4 flex gap-2">
            <TextInput name="q" defaultValue={q ?? ""} placeholder="Search name, email, ID" />
            <PrimaryButton type="submit" pendingLabel="Searching…">
              Search
            </PrimaryButton>
          </ClientFilterForm>
          <DataTable
            headers={["Employee", "Role", "Org", "Status", "Hired", ""]}
            rows={users.map((user) => [
              <div key={`${user.id}-id`}>
                <div className="font-medium">{user.name}</div>
                <div className="font-mono text-xs text-muted">{user.employeeId}</div>
                <div className="text-xs text-muted">{user.email}</div>
              </div>,
              user.role,
              [user.lob?.code, user.team?.code].filter(Boolean).join(" · ") || "—",
              <Badge key={`${user.id}-status`} tone={user.status === "ACTIVE" ? "good" : "warn"}>
                {user.status}
              </Badge>,
              user.hireDate ? calendarDateKey(user.hireDate) : "—",
              <form key={`${user.id}-status-form`} action={setUserStatusAction} className="flex gap-1">
                <input type="hidden" name="userId" value={user.id} />
                <TextSelect
                  key={`${user.id}-${user.status}`}
                  name="status"
                  defaultValue={user.status}
                  className="!py-1.5 text-xs"
                >
                  <option value="ACTIVE">ACTIVE</option>
                  <option value="INACTIVE">INACTIVE</option>
                  <option value="SUSPENDED">SUSPENDED</option>
                </TextSelect>
                <PrimaryButton type="submit" pendingLabel="Saving…" className="!px-3 !py-1.5 text-xs">
                  Save
                </PrimaryButton>
              </form>,
            ])}
          />
        </Panel>
      </div>
    </>
  );
}
