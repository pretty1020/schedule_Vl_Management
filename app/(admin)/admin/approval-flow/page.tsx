import { redirect } from "next/navigation";
import { saveApprovalHierarchyAction } from "@/app/actions/approval-hierarchy";
import { requirePermission } from "@/lib/auth/guard";
import { homePath } from "@/lib/auth/permissions";
import { getApprovalHierarchy } from "@/lib/settings/approval";
import { Field, PageHeader, Panel, PrimaryButton, TextSelect } from "@/components/ui";

function FlowFields({
  prefix,
  title,
  requireOps,
  finalApprover,
  version,
}: {
  prefix: string;
  title: string;
  requireOps: boolean;
  finalApprover: string;
  version: string;
}) {
  return (
    <Panel>
      <h2 className="text-lg font-bold text-navy">{title}</h2>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <Field
          label="Require Operations step"
          hint="Staff/non-agent leave and other flows. Agent VL always goes to Scheduling / WFM — Ops cannot approve agents."
        >
          <TextSelect
            key={`${prefix}-ops-${version}`}
            name={`${prefix}RequireOps`}
            defaultValue={requireOps ? "true" : "false"}
          >
            <option value="true">Yes — Ops then Scheduler</option>
            <option value="false">No — go straight to final approver</option>
          </TextSelect>
        </Field>
        <Field label="Final approver">
          <TextSelect
            key={`${prefix}-final-${version}`}
            name={`${prefix}FinalApprover`}
            defaultValue={finalApprover}
          >
            <option value="SCHEDULER">Scheduler</option>
            <option value="OPS_LEADER">Ops leader</option>
          </TextSelect>
        </Field>
      </div>
    </Panel>
  );
}

export default async function ApprovalFlowAdminPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string }>;
}) {
  const actor = await requirePermission("hierarchy:manage");
  if (actor.role !== "ADMIN" && actor.role !== "DIRECTOR") {
    redirect(homePath(actor.role));
  }
  const hierarchy = await getApprovalHierarchy(actor.siteId);
  const params = await searchParams;
  const version = [
    hierarchy.swap.requireOps ? "1" : "0",
    hierarchy.swap.finalApprover,
    hierarchy.leave.requireOps ? "1" : "0",
    hierarchy.leave.finalApprover,
    hierarchy.scheduleChange.requireOps ? "1" : "0",
    hierarchy.scheduleChange.finalApprover,
  ].join("-");

  return (
    <>
      <PageHeader
        eyebrow="Administration"
        title="Approval hierarchy"
        description="Admin and Director+ only. Agent VL always routes to Scheduling / WFM; Ops steps apply to staff leave, swaps, and schedule changes."
      />
      {params.saved === "1" ? (
        <Panel className="mb-4 border-sky/40 bg-[color-mix(in_srgb,var(--sky)_10%,white)]">
          <p className="text-sm font-semibold text-navy">Approval hierarchy saved.</p>
          <p className="mt-1 text-sm text-muted">
            Leave Ops step: {hierarchy.leave.requireOps ? "required" : "off"} · Swap Ops step:{" "}
            {hierarchy.swap.requireOps ? "required" : "off"} · Schedule-change Ops step:{" "}
            {hierarchy.scheduleChange.requireOps ? "required" : "off"}
          </p>
        </Panel>
      ) : null}
      <form action={saveApprovalHierarchyAction} className="space-y-4" key={version}>
        <FlowFields
          prefix="swap"
          title="Shift swaps"
          requireOps={hierarchy.swap.requireOps}
          finalApprover={hierarchy.swap.finalApprover}
          version={version}
        />
        <FlowFields
          prefix="leave"
          title="Vacation leave"
          requireOps={hierarchy.leave.requireOps}
          finalApprover={hierarchy.leave.finalApprover}
          version={version}
        />
        <FlowFields
          prefix="scheduleChange"
          title="Schedule changes"
          requireOps={hierarchy.scheduleChange.requireOps}
          finalApprover={hierarchy.scheduleChange.finalApprover}
          version={version}
        />
        <PrimaryButton type="submit" pendingLabel="Saving…">
          Save approval hierarchy
        </PrimaryButton>
      </form>
    </>
  );
}
