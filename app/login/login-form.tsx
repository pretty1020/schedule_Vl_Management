"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { DEMO_ACCOUNTS } from "@/lib/demo/credentials";
import { Field, PrimaryButton, TextInput } from "@/components/ui";
import { credentialsLogin, type LoginState } from "@/app/login/actions";

function SubmitButton({ label = "Sign in" }: { label?: string }) {
  const { pending } = useFormStatus();
  return (
    <PrimaryButton
      type="submit"
      pending={pending}
      pendingLabel="Signing in…"
      disabled={pending}
      className="w-full py-3 text-base"
    >
      {label}
    </PrimaryButton>
  );
}

function DemoSubmit({
  label,
  email,
  role,
  landsOn,
}: {
  label: string;
  email: string;
  role: string;
  landsOn: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="flex w-full flex-col rounded-xl border border-line bg-card px-3 py-2.5 text-left transition hover:border-sky hover:shadow-[var(--shadow-sm)] disabled:cursor-wait disabled:opacity-60"
    >
      <span className="text-sm font-semibold text-navy">{label}</span>
      <span className="mt-0.5 font-mono text-[0.7rem] text-muted">{email}</span>
      <span className="mt-2 text-[0.7rem] font-semibold tracking-[0.08em] text-sky uppercase">
        {pending ? "Signing in…" : `${role} · ${landsOn}`}
      </span>
    </button>
  );
}

const initialState: LoginState = { error: null };

export function LoginForm({
  callbackUrl,
  demoPassword,
  demoAdminPassword,
}: {
  callbackUrl: string | null;
  demoPassword?: string | null;
  demoAdminPassword?: string | null;
}) {
  const [state, formAction] = useActionState(credentialsLogin, initialState);

  return (
    <>
      <form action={formAction} className="mt-8 space-y-4" noValidate>
        <input type="hidden" name="callbackUrl" value={callbackUrl || "/"} />
        <Field label="Work email" error={null}>
          <TextInput
            id="email"
            name="email"
            type="email"
            autoComplete="username"
            required
            defaultValue=""
          />
        </Field>
        <Field label="Password" error={null}>
          <TextInput
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
            defaultValue=""
          />
        </Field>
        {state.error ? (
          <p role="alert" className="text-sm font-medium text-danger">
            {state.error}
          </p>
        ) : null}
        <SubmitButton />
      </form>

      {demoPassword ? (
        <section className="mt-8 rounded-2xl border border-line bg-background/80 p-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[0.7rem] font-bold tracking-[0.16em] text-sky uppercase">Demo accounts</p>
              <p className="mt-1 text-sm text-muted">
                Shared password{" "}
                <span className="font-mono font-semibold text-navy">{demoPassword}</span>
                {demoAdminPassword && demoAdminPassword !== demoPassword ? (
                  <>
                    {" "}
                    · Admin uses{" "}
                    <span className="font-mono font-semibold text-navy">{demoAdminPassword}</span>
                  </>
                ) : null}
              </p>
              <p className="mt-1 text-xs text-muted">Click an account to sign in instantly.</p>
            </div>
            <span className="rounded-full bg-[color-mix(in_srgb,var(--lime)_18%,white)] px-2.5 py-1 text-xs font-semibold text-[color:#2f6a12]">
              Dev
            </span>
          </div>
          <ul className="mt-3 grid gap-2 sm:grid-cols-2">
            {DEMO_ACCOUNTS.map((account) => (
              <li key={account.email}>
                <form action={formAction}>
                  <input type="hidden" name="email" value={account.email} />
                  <input
                    type="hidden"
                    name="password"
                    value={
                      account.role === "ADMIN" ? (demoAdminPassword ?? demoPassword) : demoPassword
                    }
                  />
                  <input type="hidden" name="callbackUrl" value={account.landsOn} />
                  <DemoSubmit
                    label={account.label}
                    email={account.email}
                    role={account.role}
                    landsOn={account.landsOn}
                  />
                </form>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}
