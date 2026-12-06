import { Prisma } from "@/generated/prisma/client";

export function availableBalance(input: {
  accrued: Prisma.Decimal | number | string;
  adjustment: Prisma.Decimal | number | string;
  used: Prisma.Decimal | number | string;
  pending: Prisma.Decimal | number | string;
}): number {
  return (
    Number(input.accrued) + Number(input.adjustment) - Number(input.used) - Number(input.pending)
  );
}

export function bucketCounter(
  bucket: "OPENER" | "MID" | "CLOSER",
  kind: "slots" | "used" | "reserved",
):
  | "openerSlots"
  | "midSlots"
  | "closerSlots"
  | "openerUsed"
  | "midUsed"
  | "closerUsed"
  | "openerReserved"
  | "midReserved"
  | "closerReserved" {
  const prefix = bucket === "OPENER" ? "opener" : bucket === "MID" ? "mid" : "closer";
  const suffix = kind === "slots" ? "Slots" : kind === "used" ? "Used" : "Reserved";
  return `${prefix}${suffix}` as
    | "openerSlots"
    | "midSlots"
    | "closerSlots"
    | "openerUsed"
    | "midUsed"
    | "closerUsed"
    | "openerReserved"
    | "midReserved"
    | "closerReserved";
}

export function remainingForBucket(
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
  },
  bucket: "OPENER" | "MID" | "CLOSER",
): number {
  const slots = allocation[bucketCounter(bucket, "slots")];
  const used = allocation[bucketCounter(bucket, "used")];
  const reserved = allocation[bucketCounter(bucket, "reserved")];
  return slots - used - reserved;
}
