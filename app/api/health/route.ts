import { prisma } from "@/lib/db/prisma";
import { log } from "@/lib/logging/logger";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return Response.json({ status: "ok", db: "up" });
  } catch (error) {
    log("error", "health_db_down", {
      name: error instanceof Error ? error.name : "Error",
    });
    return Response.json({ status: "degraded", db: "down" }, { status: 503 });
  }
}
