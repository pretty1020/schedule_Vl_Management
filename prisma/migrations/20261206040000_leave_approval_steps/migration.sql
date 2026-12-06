-- Multi-step leave approval (Ops → Scheduler), matching swaps / schedule changes.
ALTER TYPE "leave_request_status" ADD VALUE IF NOT EXISTS 'AWAITING_OPS';
ALTER TYPE "leave_request_status" ADD VALUE IF NOT EXISTS 'AWAITING_SCHEDULER';
