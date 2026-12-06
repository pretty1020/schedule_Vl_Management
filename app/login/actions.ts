"use server";

import { AuthError } from "next-auth";
import { isRedirectError } from "next/dist/client/components/redirect-error";
import { signIn } from "@/auth";
import { homePath, proxyRedirect, safeCallbackPath, type Role } from "@/lib/auth/permissions";
import { prisma } from "@/lib/db/prisma";

async function resolveRedirect(email: string, callbackUrl: string | null): Promise<string> {
  const user = await prisma.user.findUnique({
    where: { email: email.toLowerCase().trim() },
    select: { role: true },
  });
  const role = (user?.role as Role | undefined) ?? "AGENT";
  const safe = safeCallbackPath(callbackUrl);
  if (!safe) return homePath(role);
  const denied = proxyRedirect({ pathname: safe, loggedIn: true, role });
  return denied ?? safe;
}

export type LoginState = { error: string | null };

export async function credentialsLogin(
  _prev: LoginState,
  formData: FormData,
): Promise<LoginState> {
  const email = String(formData.get("email") ?? "");
  const password = String(formData.get("password") ?? "");
  const callbackUrl = String(formData.get("callbackUrl") ?? "") || null;

  if (!email || !password) {
    return { error: "Enter your work email and password." };
  }

  const redirectTo = await resolveRedirect(email, callbackUrl);

  try {
    await signIn("credentials", {
      email,
      password,
      redirectTo,
    });
    return { error: null };
  } catch (error) {
    if (isRedirectError(error)) throw error;
    if (error instanceof AuthError) {
      return { error: "Invalid email or password." };
    }
    throw error;
  }
}
