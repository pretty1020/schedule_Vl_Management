import { remainingForBucket } from "@/lib/balance";

export type HeatTone = "available" | "limited" | "full" | "waitlist" | "blackout";

export function heatTone(input: {
  remaining: number;
  waitlistEnabled: boolean;
  blackout: boolean;
  availableAtLeast?: number;
  limitedAtLeast?: number;
}): HeatTone {
  if (input.blackout) return "blackout";
  const availableAtLeast = input.availableAtLeast ?? 3;
  const limitedAtLeast = input.limitedAtLeast ?? 1;
  if (input.remaining >= availableAtLeast) return "available";
  if (input.remaining >= limitedAtLeast) return "limited";
  if (input.remaining <= 0 && input.waitlistEnabled) return "waitlist";
  return "full";
}

export function allocationRemaining(
  allocation: {
    openerSlots: number;
    midSlots: number;
    closerSlots: number;
    openerUsed: number;
    midUsed: number;
    closerUsed: number;
    openerReserved: number;
    midReserved: number;
    closerReserved: number;
  } | null,
  bucket: "OPENER" | "MID" | "CLOSER",
): number {
  if (!allocation) return 0;
  return remainingForBucket(allocation, bucket);
}
