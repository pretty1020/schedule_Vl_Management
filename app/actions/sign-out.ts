"use server";

import { redirect } from "next/navigation";
import { signOut } from "@/auth";

/** Fallback server sign-out. UI uses the client SignOutButton for faster feedback. */
export async function signOutAction() {
  await signOut({ redirect: false });
  redirect("/login");
}
