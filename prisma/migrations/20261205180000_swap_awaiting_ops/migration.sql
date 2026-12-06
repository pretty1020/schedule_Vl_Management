-- Counterpart must accept a swap before Operations can approve it.
ALTER TYPE "swap_status" ADD VALUE IF NOT EXISTS 'AWAITING_OPS';
