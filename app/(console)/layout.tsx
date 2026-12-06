import { AppShell } from "@/components/app-shell";
import { requireRole } from "@/lib/auth/guard";

export default async function ConsoleLayout({ children }: { children: React.ReactNode }) {
  const user = await requireRole([
    "OPS_TEAM_LEAD",
    "OPS_MANAGER",
    "OPS_LEADER",
    "DIRECTOR",
    "SCHEDULER",
    "WFM_LEADER",
    "ADMIN",
  ]);
  return <AppShell user={user}>{children}</AppShell>;
}
