import type { SessionUser } from "@/lib/auth/guard";

export function PhaseNote({
  eyebrow,
  title,
  phase,
  body,
}: {
  eyebrow: string;
  title: string;
  phase: string;
  body: string;
}) {
  return (
    <section className="rounded-3xl border border-line bg-card p-6 sm:p-8">
      <p className="text-xs font-semibold tracking-[0.16em] text-accent uppercase">{eyebrow}</p>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight">{title}</h1>
      <p className="mt-4 max-w-2xl text-base leading-7 text-muted">{body}</p>
      <p className="mt-6 inline-flex rounded-full bg-background px-3 py-1 text-sm font-medium">{phase}</p>
    </section>
  );
}

export function IdentityCard({ user }: { user: SessionUser }) {
  return (
    <dl className="mt-6 grid gap-3 text-sm sm:grid-cols-2">
      <div>
        <dt className="text-muted">Employee ID</dt>
        <dd className="font-medium">{user.employeeId}</dd>
      </div>
      <div>
        <dt className="text-muted">Work email</dt>
        <dd className="font-medium">{user.email}</dd>
      </div>
    </dl>
  );
}
