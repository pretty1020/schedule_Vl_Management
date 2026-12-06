import { allocationRemaining, heatTone, type HeatTone } from "@/lib/availability";
import { prisma } from "@/lib/db/prisma";
import { calendarDateKey } from "@/lib/time/timezone";

export type LeaveSlotSnapshot = {
  dateKey: string;
  bucket: "OPENER" | "MID" | "CLOSER" | "NONE";
  remaining: number;
  tone: HeatTone;
  label: string;
  needsOverride: boolean;
};

function labelFor(tone: HeatTone, remaining: number): string {
  switch (tone) {
    case "available":
      return `${remaining} open`;
    case "limited":
      return `${remaining} left`;
    case "waitlist":
      return "Waitlist";
    case "blackout":
      return "Blackout";
    default:
      return "Full";
  }
}

/** Remaining VL slots for a request date+bucket — same rules as portal availability. */
export async function leaveSlotSnapshotsForDates(
  dates: Array<{
    date: Date;
    bucket: string;
    allocationId: string;
    status: string;
  }>,
  waitlistEnabled = true,
): Promise<LeaveSlotSnapshot[]> {
  const allocationIds = [...new Set(dates.map((row) => row.allocationId))];
  const allocations = await prisma.dailyVLAllocation.findMany({
    where: { id: { in: allocationIds } },
  });
  const byId = new Map(allocations.map((row) => [row.id, row]));

  return dates.map((row) => {
    const bucket =
      row.bucket === "OPENER" || row.bucket === "MID" || row.bucket === "CLOSER"
        ? row.bucket
        : "MID";
    const allocation = byId.get(row.allocationId) ?? null;
    const remaining = allocationRemaining(allocation, bucket);
    const tone = heatTone({ remaining, waitlistEnabled, blackout: false });
    const held = [
      "PENDING",
      "AWAITING_SUPERVISOR",
      "AWAITING_OPS",
      "AWAITING_SCHEDULER",
      "AWAITING_DIRECTOR",
    ].includes(row.status);
    // Held requests already occupy a reserved slot; override only when waitlisted/full with no room.
    const needsOverride = !held && remaining <= 0;
    return {
      dateKey: calendarDateKey(row.date),
      bucket,
      remaining,
      tone,
      label: held && remaining <= 0 ? "Slot held" : labelFor(tone, remaining),
      needsOverride,
    };
  });
}
