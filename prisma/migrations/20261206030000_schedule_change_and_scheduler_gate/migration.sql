-- Scheduler gate after optional ops approval for swaps.
ALTER TYPE "swap_status" ADD VALUE IF NOT EXISTS 'AWAITING_SCHEDULER';

-- Schedule change request workflow.
DO $$ BEGIN
  CREATE TYPE "schedule_change_status" AS ENUM (
    'PENDING',
    'AWAITING_OPS',
    'AWAITING_SCHEDULER',
    'APPROVED',
    'REJECTED',
    'CANCELLED'
  );
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

CREATE TABLE IF NOT EXISTS "schedule_change_requests" (
  "id" TEXT NOT NULL,
  "site_id" TEXT NOT NULL,
  "lob_id" TEXT NOT NULL,
  "team_id" TEXT NOT NULL,
  "requester_id" TEXT NOT NULL,
  "assignment_id" TEXT NOT NULL,
  "proposed_type" "shift_type" NOT NULL,
  "proposed_bucket" "shift_bucket" NOT NULL,
  "proposed_start" TIMESTAMP(3),
  "proposed_end" TIMESTAMP(3),
  "reason" TEXT NOT NULL,
  "status" "schedule_change_status" NOT NULL DEFAULT 'PENDING',
  "before_ou_summary" JSONB,
  "after_ou_summary" JSONB,
  "decision_by_id" TEXT,
  "decision_note" TEXT,
  "decision_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "schedule_change_requests_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "schedule_changes_site_status_idx"
  ON "schedule_change_requests"("site_id", "status", "created_at");
CREATE INDEX IF NOT EXISTS "schedule_changes_requester_idx"
  ON "schedule_change_requests"("requester_id", "status");
CREATE INDEX IF NOT EXISTS "schedule_changes_assignment_idx"
  ON "schedule_change_requests"("assignment_id");

DO $$ BEGIN
  ALTER TABLE "schedule_change_requests"
    ADD CONSTRAINT "schedule_change_requests_site_id_fkey"
    FOREIGN KEY ("site_id") REFERENCES "sites"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  ALTER TABLE "schedule_change_requests"
    ADD CONSTRAINT "schedule_change_requests_lob_id_fkey"
    FOREIGN KEY ("lob_id") REFERENCES "lobs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  ALTER TABLE "schedule_change_requests"
    ADD CONSTRAINT "schedule_change_requests_team_id_fkey"
    FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  ALTER TABLE "schedule_change_requests"
    ADD CONSTRAINT "schedule_change_requests_requester_id_fkey"
    FOREIGN KEY ("requester_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  ALTER TABLE "schedule_change_requests"
    ADD CONSTRAINT "schedule_change_requests_assignment_id_fkey"
    FOREIGN KEY ("assignment_id") REFERENCES "shift_assignments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  ALTER TABLE "schedule_change_requests"
    ADD CONSTRAINT "schedule_change_requests_decision_by_id_fkey"
    FOREIGN KEY ("decision_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;
