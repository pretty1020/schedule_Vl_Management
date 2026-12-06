export const BUCKETS = ["OPENER", "MID", "CLOSER"] as const;

export type Bucket = (typeof BUCKETS)[number];

export type BucketCounts = Record<Bucket, number>;

export const ALLOCATION_STRATEGY = "LARGEST_REMAINDER_V1" as const;

export const DEFAULT_TIE_BREAK: Bucket[] = ["OPENER", "MID", "CLOSER"];

export type BucketRuleSnapshot = {
  bucket: Bucket;
  shiftStartFromMinute: number;
  shiftStartToMinute: number;
  coverageStartMinute: number;
  coverageEndMinute: number;
};

export type AllocationExplanation = {
  strategy: typeof ALLOCATION_STRATEGY;
  computedAt: string;
  tieBreak: Bucket[];
  rules: BucketRuleSnapshot[];
  inputs: {
    totalSlots: number;
    spare: BucketCounts;
    caps: BucketCounts;
    floors: BucketCounts;
    unmappedPositiveVariance: number;
  };
  result: {
    slots: BucketCounts;
    shortfall: number;
    overAllocatedBy: number;
    understaffed: boolean;
  };
  warnings: string[];
};

export type AllocationInput = {
  totalSlots: number;
  spare: BucketCounts;
  caps: BucketCounts;
  floors: BucketCounts;
  tieBreak?: Bucket[];
  unmappedPositiveVariance?: number;
  rules?: BucketRuleSnapshot[];
  computedAt?: string;
};

export type AllocationResult = {
  slots: BucketCounts;
  shortfall: number;
  overAllocatedBy: number;
  understaffed: boolean;
  warnings: string[];
  explanation: AllocationExplanation;
};
