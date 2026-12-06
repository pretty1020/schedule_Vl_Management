import {
  markAllNotificationsReadAction,
  markNotificationReadAction,
} from "@/app/actions/notifications";
import { requireUser } from "@/lib/auth/guard";
import { prisma } from "@/lib/db/prisma";
import { formatInSiteZone, DEFAULT_TIMEZONE } from "@/lib/time/timezone";
import { EmptyState, PageHeader, Panel, PrimaryButton, SecondaryButton } from "@/components/ui";

export default async function NotificationsPage() {
  const user = await requireUser();
  const rows = await prisma.notification.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
    take: 40,
  });

  return (
    <>
      <PageHeader
        eyebrow="Workspace"
        title="Notifications"
        description="In-app and email updates for leave, swaps, and schedule changes."
        actions={
          <form action={markAllNotificationsReadAction}>
            <SecondaryButton type="submit" pendingLabel="Marking…">
              Mark all read
            </SecondaryButton>
          </form>
        }
      />
      {rows.length === 0 ? (
        <EmptyState title="No notifications yet" body="Approvals and requests will appear here." />
      ) : (
        <div className="space-y-3">
          {rows.map((row) => {
            const payload = row.payload as { subject?: string; body?: string };
            return (
              <Panel key={row.id} className={row.readAt ? "opacity-80" : ""}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-[0.68rem] font-bold tracking-[0.14em] text-sky uppercase">
                      {row.channel} · {row.template}
                    </p>
                    <h2 className="mt-1 text-base font-bold text-navy">{payload.subject ?? "Update"}</h2>
                    <p className="mt-1 text-sm leading-6 text-muted">{payload.body ?? ""}</p>
                    <p className="mt-2 font-mono text-xs text-muted">
                      {formatInSiteZone(row.createdAt, DEFAULT_TIMEZONE)}
                      {row.readAt ? " · read" : " · unread"}
                    </p>
                  </div>
                  {!row.readAt ? (
                    <form action={markNotificationReadAction}>
                      <input type="hidden" name="notificationId" value={row.id} />
                      <PrimaryButton type="submit" pendingLabel="Saving…" className="!px-3 !py-2 text-xs">
                        Mark read
                      </PrimaryButton>
                    </form>
                  ) : null}
                </div>
              </Panel>
            );
          })}
        </div>
      )}
    </>
  );
}
