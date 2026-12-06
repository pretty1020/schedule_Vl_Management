"use client";

import { useState } from "react";
import { SecondaryButton } from "@/components/buttons";

async function clearSessionCookie() {
  const csrf = await fetch("/api/auth/csrf", { cache: "no-store" }).then((response) => response.json());
  await fetch("/api/auth/signout", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      csrfToken: String(csrf.csrfToken ?? ""),
      callbackUrl: "/login",
      json: "true",
    }),
    cache: "no-store",
    redirect: "manual",
  });
}

export function SignOutButton({ className }: { className?: string }) {
  const [pending, setPending] = useState(false);

  function signOutNow() {
    if (pending) return;
    setPending(true);

    const work = clearSessionCookie().catch(() => undefined);
    // Never leave the user stuck on "Signing out…": cap wait, then hard-navigate.
    void Promise.race([
      work,
      new Promise((resolve) => setTimeout(resolve, 1500)),
    ]).finally(() => {
      window.location.href = "/login";
    });
  }

  return (
    <SecondaryButton
      type="button"
      pending={pending}
      pendingLabel="Signing out…"
      onClick={signOutNow}
      className={className}
    >
      Sign out
    </SecondaryButton>
  );
}
