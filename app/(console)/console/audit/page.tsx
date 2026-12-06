import { requirePermission } from "@/lib/auth/guard";
import { prisma } from "@/lib/db/prisma";
import { Badge, DataTable, PageHeader, Panel } from "@/components/ui";

export default async function SiteAuditPage() {
  const actor = await requirePermission("audit:read:site");
  const rows = await prisma.auditLog.findMany({
    where: { siteId: actor.siteId },
    include: { actor: { select: { name: true, employeeId: true } } },
    orderBy: { createdAt: "desc" },
    take: 100,
  });

  return (
    <>
      <PageHeader eyebrow="Scheduler" title="Site audit" description="Configuration and leave decisions for your site." />
      <Panel>
        <DataTable
          headers={["When", "Actor", "Action", "Entity", "Reason"]}
          rows={rows.map((row) => [
            row.createdAt.toISOString().replace("T", " ").slice(0, 19),
            row.actor ? `${row.actor.name} (${row.actor.employeeId})` : "system",
            <Badge key={row.id} tone="accent">
              {row.action}
            </Badge>,
            `${row.entityType} · ${row.entityId.slice(0, 8)}`,
            row.reason ?? "—",
          ])}
        />
      </Panel>
    </>
  );
}
