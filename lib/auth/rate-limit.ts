import { createHash } from "node:crypto";
import { prisma } from "@/lib/db/prisma";

const LOGIN_LIMIT = 10;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;

function bucket(email: string, ip: string) {
  const key = createHash("sha256").update(`login:${email.toLowerCase()}:${ip}`).digest("hex");
  const windowStart = new Date(Math.floor(Date.now() / LOGIN_WINDOW_MS) * LOGIN_WINDOW_MS);
  return { key, windowStart };
}

export async function isLoginBlocked(email: string, ip: string): Promise<boolean> {
  const { key, windowStart } = bucket(email, ip);
  const row = await prisma.rateLimitBucket.findUnique({
    where: { key_windowStart: { key, windowStart } },
    select: { count: true },
  });
  return (row?.count ?? 0) >= LOGIN_LIMIT;
}

export async function recordLoginFailure(email: string, ip: string): Promise<void> {
  const { key, windowStart } = bucket(email, ip);
  await prisma.rateLimitBucket.upsert({
    where: { key_windowStart: { key, windowStart } },
    create: { key, windowStart, count: 1 },
    update: { count: { increment: 1 } },
  });
}
