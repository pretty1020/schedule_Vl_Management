import Link from "next/link";
import { saveSwapTeamScopeAction } from "@/app/actions/swaps";
import { requirePermission } from "@/lib/auth/guard";
import { getApprovalHierarchy } from "@/lib/settings/approval";
import { getSwapTeamScope } from "@/lib/settings/swap";
import { Field, PageHeader, Panel, PrimaryButton, TextSelect, secondaryLinkClassName } from "@/components/ui";

export default async function SwapRulesPage() {
  const actor = await requirePermission("schedule:upload");
  const scope = await getSwapTeamScope(actor.siteId);
  const hierarchy = await getApprovalHierarchy(actor.siteId);

  return (
    <>
      <PageHeader
        eyebrow="Site config"
        title="Swap rules"
        description="Control team scope for counterparts. Ops-before-scheduler approval is configured in Admin → Approval flow."
      />
      <Panel className="mb-4 max-w-xl">
        <p className="text-sm text-muted">
          Current swap hierarchy: Ops step{" "}
          <span className="font-semibold text-navy">{hierarchy.swap.requireOps ? "required" : "optional"}</span>
          , final approver <span className="font-semibold text-navy">{hierarchy.swap.finalApprover}</span>.
        </p>
        {actor.role === "ADMIN" ? (
          <Link href="/console/approval-flow" className={`${secondaryLinkClassName()} mt-3`}>
            Open approval hierarchy
          </Link>
        ) : (
          <p className="mt-2 text-xs text-muted">Ask an admin to change the optional Ops step.</p>
        )}
      </Panel>
      <Panel className="max-w-xl">
        <form action={saveSwapTeamScopeAction} className="space-y-4">
          <Field
            label="Team scope"
            hint="SAME_TEAM blocks cross-team swaps. CROSS_TEAM allows any team inside the LOB."
          >
            <TextSelect key={`scope-${scope}`} name="scope" defaultValue={scope}>
              <option value="SAME_TEAM">Same team only</option>
              <option value="CROSS_TEAM">Any team in the LOB</option>
            </TextSelect>
          </Field>
          <PrimaryButton type="submit" pendingLabel="Saving…">
            Save swap rules
          </PrimaryButton>
        </form>
      </Panel>
    </>
  );
}
