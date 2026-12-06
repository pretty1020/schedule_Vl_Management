import type { DefaultSession } from "next-auth";
import type { Role } from "@/lib/auth/permissions";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      role?: Role;
      siteId?: string;
      status?: "ACTIVE" | "INACTIVE" | "SUSPENDED";
      employeeId?: string;
    } & DefaultSession["user"];
  }
}
