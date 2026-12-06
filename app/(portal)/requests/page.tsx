import { cancelLeaveAction } from "@/app/actions/leave";
import { requireUser } from "@/lib/auth/guard";
import { prisma } from "@/lib/db/prisma";
import { availableBalance } from "@/lib/balance";
import { calendarDateKey } from "@/lib/time/timezone";
import {
  Badge,
  DataTable,
  EmptyState,
  PageHeader,
  Panel,
  SecondaryButton,
  StatCard,
} from "@/components/ui";

export default async function RequestsPage() {
  const user = await requireUser();
  const [requests, balance] = await Promise.all([
    prisma.leaveRequest.findMany({
      where: { userId: user.id },
      include: { dates: { orderBy: { date: "asc" } }, leaveType: true },
      orderBy: { submittedAt: "desc" },
      take: 50,
    }),
    prisma.leaveBalance.findFirst({
      where: { userId: user.id, year: 2026 },
      include: { leaveType: true },
    }),
  ]);

  const pending = requests.filter((request) =>
    ["PENDING", "WAITLISTED"].includes(request.status),
  ).length;
  const approved = requests.filter((request) => request.status === "APPROVED").length;
  const available = balance ? availableBalance(balance) : null;

  return (
    <>
      <PageHeader
        eyebrow="Workspace"
        title="My requests"
        description="Track vacation leave submissions and cancel anything still open."
      />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <StatCard
          label="Available VL"
          value={available === null ? "—" : available.toFixed(1)}
          hint={balance ? `Accrued ${Number(balance.accrued)} · Used ${Number(balance.used)}` : "No 2026 balance on file"}
        />
        <StatCard label="Open requests" value={pending} hint="Pending or waitlisted" />
        <StatCard label="Approved" value={approved} hint="Year-to-date in this list" />
      </div>
      {requests.length === 0 ? (
        <EmptyState
          title="No leave requests yet"
          body="Open VL availability to pick dates with remaining slots, then submit from there."
        />
      ) : (
        <Panel>
          <DataTable
            headers={["Submitted", "Type", "Dates", "Status", ""]}
            rows={requests.map((request) => [
              request.submittedAt.toISOString().slice(0, 16).replace("T", " "),
              request.leaveType.code,
              request.dates.map((date) => calendarDateKey(date.date)).join(", "),
              <Badge
                key={request.id}
                tone={
                  request.status === "APPROVED"
                    ? "good"
                    : request.status === "REJECTED" || request.status === "EXPIRED"
                      ? "bad"
                      : request.status === "WAITLISTED"
                        ? "warn"
                        : "accent"
                }
              >
                {request.status}
              </Badge>,
              ["PENDING", "WAITLISTED", "APPROVED"].includes(request.status) ? (
                <form key={`${request.id}-cancel`} action={cancelLeaveAction}>
                  <input type="hidden" name="requestId" value={request.id} />
                  <SecondaryButton type="submit" pendingLabel="Cancelling…">
                    Cancel
                  </SecondaryButton>
                </form>
              ) : (
                "—"
              ),
            ])}
          />
        </Panel>
      )}
    </>
  );
}
