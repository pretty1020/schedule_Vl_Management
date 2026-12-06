import { prisma } from "@/lib/db/prisma";

export const SWAP_TEAM_SCOPE_KEY = "swapTeamScope";

/** SAME_TEAM = counterpart must share the requester's team. CROSS_TEAM = any team in the same LOB. */
export type SwapTeamScope = "SAME_TEAM" | "CROSS_TEAM";

export async function getSwapTeamScope(siteId: string): Promise<SwapTeamScope> {
  const row = await prisma.systemSetting.findUnique({
    where: { siteId_key: { siteId, key: SWAP_TEAM_SCOPE_KEY } },
  });
  const value = row?.value;
  if (value === "SAME_TEAM" || value === "CROSS_TEAM") return value;
  return "CROSS_TEAM";
}

export async function setSwapTeamScope(siteId: string, scope: SwapTeamScope, updatedById: string) {
  await prisma.systemSetting.upsert({
    where: { siteId_key: { siteId, key: SWAP_TEAM_SCOPE_KEY } },
    create: { siteId, key: SWAP_TEAM_SCOPE_KEY, value: scope, updatedById },
    update: { value: scope, updatedById },
  });
}
