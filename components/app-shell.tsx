import Link from "next/link";
import { BrandLogo } from "@/components/brand-logo";
import { NotificationBell } from "@/components/notification-bell";
import { SignOutButton } from "@/components/sign-out-button";
import { SideNav, type NavSection } from "@/components/side-nav";
import { hasPermission, ROLE_LABELS, type Permission, type Role } from "@/lib/auth/permissions";
import type { SessionUser } from "@/lib/auth/guard";
import { prisma } from "@/lib/db/prisma";

type LinkDef = {
  href: string;
  label: string;
  anyOf: Permission[];
  section: "me" | "leave" | "coverage" | "schedule" | "rules" | "insights" | "administration";
  adminOnly?: boolean;
};

const LINKS: LinkDef[] = [
  // Me
  { href: "/profile", label: "My profile", anyOf: ["schedule:read:own"], section: "me" },
  { href: "/schedule", label: "My schedule", anyOf: ["schedule:read:own"], section: "me" },
  { href: "/notifications", label: "Notifications", anyOf: ["schedule:read:own"], section: "me" },
  { href: "/guide", label: "How it works", anyOf: ["schedule:read:own"], section: "me" },
  // Leave (self + ops)
  { href: "/availability", label: "Request leave", anyOf: ["schedule:read:own"], section: "leave" },
  { href: "/requests", label: "My requests", anyOf: ["leave:apply"], section: "leave" },
  { href: "/console/queue", label: "Leave queue", anyOf: ["leave:decide"], section: "leave" },
  {
    href: "/console/planner",
    label: "Leave planner",
    anyOf: ["allocation:plan", "allocation:override"],
    section: "leave",
  },
  // Coverage
  { href: "/console/team-schedules", label: "Team schedules", anyOf: ["schedule:read:team"], section: "coverage" },
  { href: "/console/staffing", label: "Weekly staffing", anyOf: ["schedule:read:team"], section: "coverage" },
  { href: "/console/coverage", label: "Team coverage", anyOf: ["schedule:read:team"], section: "coverage" },
  // Schedule changes / edits
  { href: "/swaps", label: "Swaps", anyOf: ["swap:request"], section: "schedule" },
  { href: "/schedule-changes", label: "Change my shift", anyOf: ["swap:request"], section: "schedule" },
  {
    href: "/console/schedule-changes",
    label: "Schedule changes",
    anyOf: ["schedule:upload", "leave:decide"],
    section: "schedule",
  },
  {
    href: "/console/edit-schedule",
    label: "Edit schedule",
    anyOf: ["schedule:upload"],
    section: "schedule",
  },
  { href: "/console/uploads", label: "Uploads", anyOf: ["schedule:upload"], section: "schedule" },
  // Rules & policy
  { href: "/console/bucket-rules", label: "Bucket rules", anyOf: ["bucket-rule:manage"], section: "rules" },
  { href: "/console/blackouts", label: "Blackouts", anyOf: ["blackout:manage"], section: "rules" },
  { href: "/console/holidays", label: "Holidays", anyOf: ["holiday:manage"], section: "rules" },
  { href: "/console/swap-rules", label: "Swap rules", anyOf: ["schedule:upload"], section: "rules" },
  {
    href: "/console/approval-flow",
    label: "Approval flow",
    anyOf: ["hierarchy:manage"],
    section: "rules",
  },
  // Insights
  { href: "/console/dashboard", label: "Dashboard", anyOf: ["dashboard:read"], section: "insights" },
  { href: "/console/reports", label: "Reports", anyOf: ["report:read"], section: "insights" },
  { href: "/console/audit", label: "Site audit", anyOf: ["audit:read:site"], section: "insights" },
  // Administration
  { href: "/admin/users", label: "Users", anyOf: ["user:manage"], section: "administration", adminOnly: true },
  { href: "/admin/org", label: "Organization", anyOf: ["org:manage"], section: "administration", adminOnly: true },
  {
    href: "/admin/approval-flow",
    label: "Approval flow",
    anyOf: ["hierarchy:manage"],
    section: "administration",
    adminOnly: true,
  },
  {
    href: "/admin/leave-types",
    label: "Leave types",
    anyOf: ["policy:manage"],
    section: "administration",
    adminOnly: true,
  },
  {
    href: "/admin/templates",
    label: "Email templates",
    anyOf: ["template:manage"],
    section: "administration",
    adminOnly: true,
  },
  { href: "/admin/audit", label: "Full audit", anyOf: ["audit:read"], section: "administration", adminOnly: true },
];

const SECTION_META: Array<{ key: LinkDef["section"]; title: string }> = [
  { key: "me", title: "Me" },
  { key: "leave", title: "Leave" },
  { key: "coverage", title: "Coverage" },
  { key: "schedule", title: "Schedule" },
  { key: "rules", title: "Rules" },
  { key: "insights", title: "Insights" },
  { key: "administration", title: "Admin" },
];

export async function AppShell({ user, children }: { user: SessionUser; children: React.ReactNode }) {
  const [unreadNotifications, profile] = await Promise.all([
    prisma.notification.count({
      where: { userId: user.id, readAt: null },
    }),
    prisma.user.findUnique({
      where: { id: user.id },
      select: {
        supervisor: { select: { name: true, role: true } },
      },
    }),
  ]);
  const supervisorName = profile?.supervisor?.name ?? null;

  const visible = LINKS.filter((link) => {
    if (!link.anyOf.some((permission) => hasPermission(user.role, permission))) return false;
    if (link.adminOnly && user.role !== "ADMIN") return false;
    return true;
  });

  const sections: NavSection[] = SECTION_META.map((section) => ({
    id: section.key,
    title: section.title,
    items: visible
      .filter((link) => link.section === section.key)
      .map((link) => ({ href: link.href, label: link.label })),
  })).filter((section) => section.items.length > 0);

  return (
    <div className="min-h-full lg:grid lg:grid-cols-[272px_1fr]">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-20 focus:rounded-xl focus:bg-card focus:px-3 focus:py-2"
      >
        Skip to content
      </a>

      <aside className="border-b border-white/10 bg-sidebar text-sidebar-text lg:min-h-full lg:border-b-0 lg:border-r lg:border-white/10">
        <div className="flex h-full flex-col px-4 py-5">
          <BrandLogo href={homeHref(user.role)} invert />
          <p className="mt-4 px-1 text-xs leading-5 text-sidebar-muted">
            Schedule · Leave · Staffing
          </p>
          <div className="mt-6 flex-1 overflow-y-auto pb-4">
            <SideNav sections={sections} />
          </div>
          <div className="relative z-20 mt-auto shrink-0 rounded-2xl border border-white/10 bg-white/5 p-3">
            <Link href="/profile" className="block rounded-xl transition hover:bg-white/5">
              <p className="text-sm font-semibold text-white">{user.name}</p>
              <p className="mt-0.5 text-xs text-sidebar-muted">
                {roleLabel(user.role)} · {user.employeeId}
              </p>
              {supervisorName ? (
                <p className="mt-2 text-[0.7rem] leading-4 text-sidebar-muted">
                  Supervisor · <span className="text-sidebar-text">{supervisorName}</span>
                </p>
              ) : (
                <p className="mt-2 text-[0.7rem] text-sidebar-muted">Open profile</p>
              )}
            </Link>
            <div className="mt-3">
              <SignOutButton className="w-full border-white/15 bg-transparent text-sidebar-text hover:border-sky hover:bg-white/5 hover:text-white" />
            </div>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-30 border-b border-line bg-card/90 backdrop-blur">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
            <div>
              <p className="text-[0.68rem] font-bold tracking-[0.16em] text-sky uppercase">WFM Commons</p>
              <p className="text-sm font-semibold text-navy">{workspaceLabel(user.role)}</p>
            </div>
            <div className="flex items-center gap-2">
              <NotificationBell unread={unreadNotifications} />
              <span className="hidden rounded-full bg-[color-mix(in_srgb,var(--lime)_18%,white)] px-2.5 py-1 text-xs font-semibold text-[color:#2f6a12] sm:inline-flex">
                {roleLabel(user.role)}
              </span>
              <span className="hidden rounded-full border border-line bg-background px-2.5 py-1 font-mono text-xs text-muted sm:inline-flex">
                {user.employeeId}
              </span>
              <SignOutButton className="!px-3 !py-2 text-xs sm:text-sm" />
            </div>
          </div>
        </header>
        <main id="main" className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}

function roleLabel(role: Role): string {
  return ROLE_LABELS[role] ?? role;
}

function workspaceLabel(role: Role): string {
  switch (role) {
    case "ADMIN":
      return "Administration workspace";
    case "SCHEDULER":
    case "WFM_LEADER":
      return "Scheduling workspace";
    case "OPS_TEAM_LEAD":
    case "OPS_MANAGER":
    case "OPS_LEADER":
    case "DIRECTOR":
      return "Ops workspace";
    default:
      return "Agent workspace";
  }
}

function homeHref(role: Role): string {
  switch (role) {
    case "ADMIN":
      return "/admin/users";
    case "SCHEDULER":
    case "WFM_LEADER":
    case "OPS_TEAM_LEAD":
    case "OPS_MANAGER":
    case "OPS_LEADER":
    case "DIRECTOR":
      return "/console/queue";
    default:
      return "/schedule";
  }
}
