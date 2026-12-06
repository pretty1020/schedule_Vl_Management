import {
  lockAllocationAction,
  overrideAllocationAction,
  resetAllocationAutoAction,
  setTotalSlotsAction,
} from "@/app/actions/allocation";
import { getSessionUser, requirePermission } from "@/lib/auth/guard";
import { hasPermission } from "@/lib/auth/permissions";
import { prisma } from "@/lib/db/prisma";
import { listAccessibleLobs } from "@/lib/scope";
import { remainingForBucket } from "@/lib/balance";
import { calendarDateKey } from "@/lib/time/timezone";
import {
  Badge,
  DataTable,
  ClientFilterForm,
  EmptyState,
  Field,
  PageHeader,
  Panel,
  PrimaryButton,
  SecondaryButton,
  TextInput,
  TextSelect,
} from "@/components/ui";
import { redirect } from "next/navigation";
import { homePath } from "@/lib/auth/permissions";

export default async function PlannerPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string; lobId?: string }>;
}) {
  const sessionUser = await getSessionUser();
  if (!sessionUser) redirect("/login");
  if (
    !hasPermission(sessionUser.role, "allocation:plan") &&
    !hasPermission(sessionUser.role, "allocation:override")
  ) {
    redirect(homePath(sessionUser.role));
  }
  const user = sessionUser;
  // Touch requirePermission for audit of elevated route when planner-capable
  if (hasPermission(user.role, "allocation:plan")) {
    await requirePermission("allocation:plan");
  } else {
    await requirePermission("allocation:override");
  }

  const params = await searchParams;
  const dateKey = params.date && /^\d{4}-\d{2}-\d{2}$/.test(params.date) ? params.date : "2026-12-10";
  const [y, m, d] = dateKey.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  const lobs = await listAccessibleLobs(user.id, user.role, user.siteId);
  const lobId = params.lobId && lobs.some((lob) => lob.id === params.lobId) ? params.lobId : lobs[0]?.id;

  const allocations = lobId
    ? await prisma.dailyVLAllocation.findMany({
        where: { lobId, date },
        include: { lob: true, leaveType: true },
      })
    : [];

  const canPlan = hasPermission(user.role, "allocation:plan");
  const canOverride = hasPermission(user.role, "allocation:override");
  const canLock = hasPermission(user.role, "allocation:lock");

  return (
    <>
      <PageHeader
        eyebrow="Operations"
        title="Daily VL planner"
        description={
          canPlan
            ? "Set the daily cap, override bucket splits with a reason, lock numbers, or reset to Auto."
            : "Override bucket splits with a reason when coverage needs a one-off adjustment."
        }
      />
      <Panel className="mb-6">
        <ClientFilterForm className="flex flex-wrap gap-3">
          <TextInput name="date" type="date" defaultValue={dateKey} />
          <TextSelect name="lobId" defaultValue={lobId ?? ""}>
            {lobs.map((lob) => (
              <option key={lob.id} value={lob.id}>
                {lob.code}
              </option>
            ))}
          </TextSelect>
          <PrimaryButton type="submit" pendingLabel="Loading…">
            Load
          </PrimaryButton>
        </ClientFilterForm>
      </Panel>
      {allocations.length === 0 ? (
        <EmptyState
          title="No allocation for this day"
          body="Pick another date or LOB, or recompute after schedule and over/under uploads."
        />
      ) : null}
      {allocations.map((allocation) => (
        <Panel key={allocation.id} className="mb-6 space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-xl font-semibold">
              {allocation.lob.code} · {calendarDateKey(allocation.date)} · {allocation.leaveType.code}
            </h2>
            <Badge tone={allocation.mode === "OVERRIDDEN" ? "warn" : "good"}>{allocation.mode}</Badge>
            {allocation.lockedAt ? <Badge tone="accent">Locked</Badge> : null}
            {allocation.understaffed ? <Badge tone="bad">Understaffed</Badge> : null}
          </div>
          <DataTable
            headers={["Bucket", "Slots", "Used", "Reserved", "Remaining"]}
            rows={(["OPENER", "MID", "CLOSER"] as const).map((bucket) => [
              bucket,
              bucket === "OPENER"
                ? allocation.openerSlots
                : bucket === "MID"
                  ? allocation.midSlots
                  : allocation.closerSlots,
              bucket === "OPENER"
                ? allocation.openerUsed
                : bucket === "MID"
                  ? allocation.midUsed
                  : allocation.closerUsed,
              bucket === "OPENER"
                ? allocation.openerReserved
                : bucket === "MID"
                  ? allocation.midReserved
                  : allocation.closerReserved,
              remainingForBucket(allocation, bucket),
            ])}
          />
          <p className="text-sm text-muted">
            Total slots {allocation.totalSlots} · shortfall {allocation.shortfall} · over-allocated{" "}
            {allocation.overAllocatedBy}
            {allocation.overrideReason ? ` · ${allocation.overrideReason}` : ""}
          </p>
          <div
            className={`grid gap-4 ${canPlan || canLock ? "lg:grid-cols-3" : "lg:grid-cols-1 lg:max-w-md"}`}
          >
            {canPlan ? (
              <form action={setTotalSlotsAction} className="space-y-2">
                <input type="hidden" name="allocationId" value={allocation.id} />
                <Field label="Total slots">
                  <TextInput name="totalSlots" type="number" defaultValue={allocation.totalSlots} />
                </Field>
                <PrimaryButton type="submit" pendingLabel="Updating…">
                  Update total
                </PrimaryButton>
              </form>
            ) : null}
            {canOverride ? (
              <form action={overrideAllocationAction} className="space-y-2">
                <input type="hidden" name="allocationId" value={allocation.id} />
                <Field label="Opener">
                  <TextInput name="openerSlots" type="number" defaultValue={allocation.openerSlots} />
                </Field>
                <Field label="Mid">
                  <TextInput name="midSlots" type="number" defaultValue={allocation.midSlots} />
                </Field>
                <Field label="Closer">
                  <TextInput name="closerSlots" type="number" defaultValue={allocation.closerSlots} />
                </Field>
                <Field label="Reason">
                  <TextInput name="reason" required />
                </Field>
                <PrimaryButton type="submit" pendingLabel="Saving override…">
                  Override split
                </PrimaryButton>
              </form>
            ) : null}
            {canPlan || canLock ? (
              <div className="space-y-2">
                {canLock ? (
                  <form action={lockAllocationAction}>
                    <input type="hidden" name="allocationId" value={allocation.id} />
                    <input type="hidden" name="lock" value={allocation.lockedAt ? "0" : "1"} />
                    <SecondaryButton
                      type="submit"
                      pendingLabel={allocation.lockedAt ? "Unlocking…" : "Locking…"}
                    >
                      {allocation.lockedAt ? "Unlock" : "Lock"}
                    </SecondaryButton>
                  </form>
                ) : null}
                {canPlan ? (
                  <form action={resetAllocationAutoAction}>
                    <input type="hidden" name="allocationId" value={allocation.id} />
                    <SecondaryButton type="submit" pendingLabel="Resetting…">
                      Reset to Auto
                    </SecondaryButton>
                  </form>
                ) : null}
              </div>
            ) : null}
          </div>
        </Panel>
      ))}
    </>
  );
}
