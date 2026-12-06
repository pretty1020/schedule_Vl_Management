import Link from "next/link";

export function NotificationBell({ unread }: { unread: number }) {
  return (
    <Link
      href="/notifications"
      className="relative inline-flex items-center justify-center rounded-xl border border-line bg-background px-3 py-2 text-xs font-semibold text-navy transition hover:border-sky hover:text-sky sm:text-sm"
      aria-label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
    >
      Notifications
      {unread > 0 ? (
        <span className="ml-2 inline-flex min-w-5 items-center justify-center rounded-full bg-sky px-1.5 py-0.5 text-[0.65rem] font-bold text-white">
          {unread > 99 ? "99+" : unread}
        </span>
      ) : null}
    </Link>
  );
}
