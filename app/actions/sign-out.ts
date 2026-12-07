"use server";

import { signOut } from "@/auth";

/** Server-side sign-out used by forms / progressive enhancement. */
export async function signOutAction() {
  await signOut({ redirectTo: "/login" });
}
