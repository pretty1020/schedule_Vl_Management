export { allocateDailyVl, emptyBuckets, sumBuckets } from "@/lib/allocation/engine";
export {
  aggregateCaps,
  aggregateSpare,
  computeSpareAndCaps,
  decideRecompute,
  recomputeDailyAllocation,
  recomputeForStaffingBatch,
  usedCounts,
  type AllocationActor,
  type AllocationDb,
  type RecomputeDailyAllocationInput,
  type RecomputeDecision,
  type SpareAndCaps,
} from "@/lib/allocation/persist";
export {
  ALLOCATION_STRATEGY,
  BUCKETS,
  DEFAULT_TIE_BREAK,
  type AllocationExplanation,
  type AllocationInput,
  type AllocationResult,
  type Bucket,
  type BucketCounts,
  type BucketRuleSnapshot,
} from "@/lib/allocation/types";
