import { describe, expect, it } from "vitest";
import { DEFAULT_APPROVAL_HIERARCHY } from "@/lib/settings/approval-types";
import {
  canActOnApprovalStep,
  canApproveAgentLeave,
  canDecideLeave,
  initialLeaveStatusForRequester,
} from "@/lib/settings/approval-rules";

describe("agent vs staff leave approval", () => {
  const hierarchy = DEFAULT_APPROVAL_HIERARCHY;

  it("routes agents straight to scheduling and staff to supervisor when assigned", () => {
    expect(initialLeaveStatusForRequester("AGENT", hierarchy.leave, true)).toBe("AWAITING_SCHEDULER");
    expect(initialLeaveStatusForRequester("OPS_LEADER", hierarchy.leave, true)).toBe(
      "AWAITING_SUPERVISOR",
    );
    expect(
      initialLeaveStatusForRequester("SCHEDULER", { requireOps: true, finalApprover: "SCHEDULER" }, false),
    ).toBe("AWAITING_OPS");
  });

  it("blocks ops from approving agent VL", () => {
    expect(canApproveAgentLeave("OPS_LEADER")).toBe(false);
    expect(canApproveAgentLeave("OPS_TEAM_LEAD")).toBe(false);
    expect(canApproveAgentLeave("SCHEDULER")).toBe(true);
    expect(canApproveAgentLeave("WFM_LEADER")).toBe(true);

    expect(canDecideLeave("OPS_LEADER", hierarchy, "AWAITING_SCHEDULER", "AGENT")).toBe(false);
    expect(canDecideLeave("SCHEDULER", hierarchy, "AWAITING_SCHEDULER", "AGENT")).toBe(true);
    expect(canActOnApprovalStep("OPS_LEADER", hierarchy.leave, "AWAITING_SCHEDULER", "AGENT")).toBe(
      false,
    );
    expect(canActOnApprovalStep("OPS_LEADER", hierarchy.leave, "AWAITING_OPS", "OPS_LEADER")).toBe(
      true,
    );
  });
});
