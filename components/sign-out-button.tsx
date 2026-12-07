"use client";

import { useState } from "react";
import { signOut } from "next-auth/react";
import { SecondaryButton } from "@/components/buttons";

export function SignOutButton({ className }: { className?: string }) {
  const [pending, setPending] = useState(false);

  async function signOutNow() {
    if (pending) return;
    setPending(true);
    try {
      await signOut({ callbackUrl: "/login", redirect: true });
    } catch {
      // If the client helper fails, force a hard navigation to the Auth.js sign-out route.
      window.location.href = "/api/auth/signout?callbackUrl=/login";
    }
  }

  return (
    <SecondaryButton
      type="button"
      pending={pending}
      pendingLabel="Signing out…"
      onClick={() => {
        void signOutNow();
      }}
      className={className}
    >
      Sign out
    </SecondaryButton>
  );
}
