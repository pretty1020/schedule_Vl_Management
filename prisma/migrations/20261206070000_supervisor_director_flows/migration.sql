-- Leave: non-agent staff route to immediate supervisor first.
ALTER TYPE "leave_request_status" ADD VALUE IF NOT EXISTS 'AWAITING_SUPERVISOR' BEFORE 'AWAITING_OPS';

-- Swap / schedule-change: Director+ review for overrides & special consideration.
ALTER TYPE "swap_status" ADD VALUE IF NOT EXISTS 'AWAITING_DIRECTOR' BEFORE 'APPROVED';
ALTER TYPE "schedule_change_status" ADD VALUE IF NOT EXISTS 'AWAITING_DIRECTOR' BEFORE 'APPROVED';

-- Remove calendar feed feature.
DROP TABLE IF EXISTS "calendar_feed_tokens";
