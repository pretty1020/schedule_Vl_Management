import NextAuth, { type NextAuthConfig } from "next-auth";
import { PrismaAdapter } from "@auth/prisma-adapter";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";
import MicrosoftEntraID from "next-auth/providers/microsoft-entra-id";
import { headers } from "next/headers";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { verifyPassword } from "@/lib/auth/password";
import { isLoginBlocked, recordLoginFailure } from "@/lib/auth/rate-limit";
import { log } from "@/lib/logging/logger";
import type { Role } from "@/lib/auth/permissions";

const credentialsSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1).max(200),
});

function clientIp(headerList: Headers): string {
  const forwarded = headerList.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]?.trim() || "unknown";
  return headerList.get("x-real-ip") ?? "unknown";
}

const providers: NextAuthConfig["providers"] = [
  Credentials({
    credentials: {
      email: { label: "Work email", type: "email" },
      password: { label: "Password", type: "password" },
    },
    authorize: async (credentials) => {
      const parsed = credentialsSchema.safeParse(credentials);
      if (!parsed.success) return null;
      const email = parsed.data.email.toLowerCase().trim();
      let ip = "unknown";
      try {
        const headerList = await headers();
        ip = clientIp(headerList);
      } catch {
        // Server Action / non-request contexts may not expose headers(); still allow login.
        ip = "server-action";
      }
      try {
        if (await isLoginBlocked(email, ip)) {
          log("warn", "login_rate_limited");
          return null;
        }
        const user = await prisma.user.findUnique({
          where: { email },
          include: { credential: true },
        });
        const passwordOk =
          !!user?.credential &&
          !user.deletedAt &&
          user.status === "ACTIVE" &&
          (await verifyPassword(parsed.data.password, user.credential.passwordHash));
        if (!passwordOk) {
          await recordLoginFailure(email, ip);
          log("info", "login_rejected");
          return null;
        }
        log("info", "login_succeeded", { userId: user.id, role: user.role });
        return { id: user.id, email: user.email, name: user.name };
      } catch (error) {
        log("error", "login_failed_closed", {
          name: error instanceof Error ? error.name : "Error",
          message: error instanceof Error ? error.message.slice(0, 120) : "unknown",
        });
        return null;
      }
    },
  }),
];

if (process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET) {
  providers.push(
    Google({
      clientId: process.env.AUTH_GOOGLE_ID,
      clientSecret: process.env.AUTH_GOOGLE_SECRET,
    }),
  );
}

if (process.env.AUTH_MICROSOFT_ID && process.env.AUTH_MICROSOFT_SECRET) {
  providers.push(
    MicrosoftEntraID({
      clientId: process.env.AUTH_MICROSOFT_ID,
      clientSecret: process.env.AUTH_MICROSOFT_SECRET,
      issuer: process.env.AUTH_MICROSOFT_TENANT_ID
        ? `https://login.microsoftonline.com/${process.env.AUTH_MICROSOFT_TENANT_ID}/v2.0`
        : undefined,
    }),
  );
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  adapter: PrismaAdapter(prisma),
  // Credentials cannot use database sessions. The cookie is a 12-hour JWT that
  // only carries the user id; role and status are read from the database below.
  session: { strategy: "jwt", maxAge: 60 * 60 * 12 },
  trustHost: true,
  pages: { signIn: "/login" },
  providers,
  callbacks: {
    async jwt({ token, user }) {
      if (user?.id) token.sub = user.id;
      return token;
    },
    async session({ session, token }) {
      if (!token.sub) return session;
      const dbUser = await prisma.user.findUnique({
        where: { id: token.sub },
        select: {
          id: true,
          role: true,
          siteId: true,
          status: true,
          employeeId: true,
          name: true,
          email: true,
          deletedAt: true,
        },
      });
      if (!dbUser || dbUser.deletedAt || dbUser.status !== "ACTIVE") {
        return session;
      }
      session.user.id = dbUser.id;
      session.user.role = dbUser.role as Role;
      session.user.siteId = dbUser.siteId;
      session.user.status = dbUser.status;
      session.user.employeeId = dbUser.employeeId;
      session.user.name = dbUser.name;
      session.user.email = dbUser.email;
      return session;
    },
  },
});
