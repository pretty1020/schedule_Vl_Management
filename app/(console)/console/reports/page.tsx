import { requirePermission } from "@/lib/auth/guard";
import { prisma } from "@/lib/db/prisma";
import { listAccessibleLobs } from "@/lib/scope";
import { PageHeader, Panel, DataTable, Badge, StatCard } from "@/components/ui";

export default async function ReportsPage() {
  const actor = await requirePermission("report:read");
  const lobs = await listAccessibleLobs(actor.id, actor.role, actor.siteId);
  const lobIds = lobs.map((lob) => lob.id);

  const [requests, overrides, allocations] = await Promise.all([
    prisma.leaveRequest.groupBy({
      by: ["status"],
      where: { siteId: actor.siteId, lobId: { in: lobIds } },
      _count: { _all: true },
    }),
    prisma.auditLog.findMany({
      where: { siteId: actor.siteId, action: "ALLOCATION_OVERRIDDEN" },
      orderBy: { createdAt: "desc" },
      take: 20,
    }),
    prisma.dailyVLAllocation.findMany({
      where: { siteId: actor.siteId, lobId: { in: lobIds }, date: { gte: new Date(Date.UTC(2026, 11, 1)) } },
      select: {
        totalSlots: true,
        openerUsed: true,
        midUsed: true,
        closerUsed: true,
        shortfall: true,
        overAllocatedBy: true,
        mode: true,
      },
    }),
  ]);

  const used = allocations.reduce(
    (sum, row) => sum + row.openerUsed + row.midUsed + row.closerUsed,
    0,
  );
  const slots = allocations.reduce((sum, row) => sum + row.totalSlots, 0);

  return (
    <>
      <PageHeader
        eyebrow="Reports"
        title="Leave utilization"
        description="Snapshot of VL demand, shortfall, and recent overrides for your scope."
      />
      <div className="grid gap-4 md:grid-cols-3">
        <StatCard label="Slots opened" value={slots} hint="Across published VL plans in your scope" />
        <StatCard label="Approved used" value={used} hint="Leave days already approved" />
        <StatCard
          label="Utilization"
          value={slots ? `${Math.round((used / slots) * 100)}%` : "—"}
          hint="Used seats versus opened slots"
        />
      </div>
      <Panel className="mt-6">
        <h2 className="mb-3 text-lg font-semibold">Requests by status</h2>
        <DataTable
          headers={["Status", "Count"]}
          rows={requests.map((row) => [
            <Badge key={row.status}>{row.status}</Badge>,
            row._count._all,
          ])}
        />
      </Panel>
      <Panel className="mt-6">
        <h2 className="mb-3 text-lg font-semibold">Recent overrides</h2>
        <DataTable
          headers={["When", "Entity", "Reason"]}
          rows={overrides.map((row) => [
            row.createdAt.toISOString().slice(0, 16).replace("T", " "),
            row.entityId.slice(0, 8),
            row.reason ?? "—",
          ])}
        />
      </Panel>
    </>
  );
}
