import "dotenv/config";
import { randomUUID } from "node:crypto";
import { createPrismaClient } from "../lib/db/prisma.ts";
import { hashPassword } from "../lib/auth/password.ts";

const email = (process.env.ADMIN_EMAIL || "support@wfmcommons.com").toLowerCase().trim();
const password = process.env.ADMIN_PASSWORD || "";
if (password.length < 8) {
  throw new Error("Set ADMIN_PASSWORD to at least 8 characters.");
}

const prisma = createPrismaClient(process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL);
const passwordHash = await hashPassword(password);

const site = await prisma.site.findFirst({ where: { deletedAt: null }, orderBy: { createdAt: "asc" } });
if (!site) {
  throw new Error("No site found. Run npm run db:seed first.");
}

const existingByEmail = await prisma.user.findUnique({ where: { email } });
const legacyAdmin = await prisma.user.findFirst({
  where: { role: "ADMIN", deletedAt: null, NOT: { email } },
  orderBy: { createdAt: "asc" },
});

let userId;
if (existingByEmail) {
  userId = existingByEmail.id;
  await prisma.user.update({
    where: { id: userId },
    data: {
      role: "ADMIN",
      status: "ACTIVE",
      deletedAt: null,
      name: existingByEmail.name || "WFM Admin",
      employeeId: existingByEmail.employeeId || "ADM001",
    },
  });
} else if (legacyAdmin) {
  userId = legacyAdmin.id;
  await prisma.user.update({
    where: { id: userId },
    data: {
      email,
      role: "ADMIN",
      status: "ACTIVE",
      deletedAt: null,
      name: "WFM Admin",
    },
  });
} else {
  userId = randomUUID();
  await prisma.user.create({
    data: {
      id: userId,
      employeeId: "ADM001",
      name: "WFM Admin",
      email,
      personalEmail: "support@wfmcommons.com",
      role: "ADMIN",
      status: "ACTIVE",
      siteId: site.id,
      jobTitle: "Administrator",
      isTeamLead: false,
      hireDate: new Date("2015-01-15T00:00:00.000Z"),
    },
  });
}

await prisma.credential.upsert({
  where: { userId },
  create: { userId, passwordHash },
  update: { passwordHash },
});

console.log(JSON.stringify({ ok: true, email, userId, siteId: site.id }, null, 2));
await prisma.$disconnect();
