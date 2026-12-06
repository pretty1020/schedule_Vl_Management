-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "role" AS ENUM ('AGENT', 'SCHEDULER', 'OPS_LEADER', 'ADMIN');

-- CreateEnum
CREATE TYPE "user_status" AS ENUM ('ACTIVE', 'INACTIVE', 'SUSPENDED');

-- CreateEnum
CREATE TYPE "shift_type" AS ENUM ('WORK', 'RDO', 'HOLIDAY', 'LEAVE');

-- CreateEnum
CREATE TYPE "shift_bucket" AS ENUM ('OPENER', 'MID', 'CLOSER', 'NONE');

-- CreateEnum
CREATE TYPE "shift_source" AS ENUM ('UPLOAD', 'MANUAL', 'SWAP');

-- CreateEnum
CREATE TYPE "upload_kind" AS ENUM ('SCHEDULE', 'OVER_UNDER', 'USER_IMPORT');

-- CreateEnum
CREATE TYPE "upload_status" AS ENUM ('PENDING', 'VALIDATED', 'COMMITTED', 'REJECTED', 'ROLLED_BACK', 'FAILED');

-- CreateEnum
CREATE TYPE "upload_row_status" AS ENUM ('VALID', 'ERROR');

-- CreateEnum
CREATE TYPE "allocation_mode" AS ENUM ('AUTO', 'OVERRIDDEN');

-- CreateEnum
CREATE TYPE "leave_request_status" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED', 'WAITLISTED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "balance_ledger_reason" AS ENUM ('ACCRUAL', 'RESERVE', 'RELEASE', 'APPROVAL', 'CANCELLATION', 'ADJUSTMENT', 'EXPIRY');

-- CreateEnum
CREATE TYPE "swap_kind" AS ENUM ('SHIFT', 'RDO');

-- CreateEnum
CREATE TYPE "swap_status" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "notification_channel" AS ENUM ('EMAIL', 'IN_APP');

-- CreateEnum
CREATE TYPE "notification_status" AS ENUM ('QUEUED', 'SENDING', 'SENT', 'DELIVERED', 'BOUNCED', 'COMPLAINED', 'FAILED', 'SUPPRESSED');

-- CreateTable
CREATE TABLE "sites" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "timezone" TEXT NOT NULL DEFAULT 'Asia/Manila',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "deleted_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sites_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lobs" (
    "id" TEXT NOT NULL,
    "site_id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "deleted_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "lobs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "teams" (
    "id" TEXT NOT NULL,
    "site_id" TEXT NOT NULL,
    "lob_id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "deleted_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "teams_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "employee_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "work_email" TEXT NOT NULL,
    "email_verified" TIMESTAMP(3),
    "image" TEXT,
    "personal_email" TEXT,
    "role" "role" NOT NULL,
    "status" "user_status" NOT NULL DEFAULT 'ACTIVE',
    "site_id" TEXT NOT NULL,
    "lob_id" TEXT,
    "team_id" TEXT,
    "supervisor_id" TEXT,
    "job_title" TEXT,
    "is_team_lead" BOOLEAN NOT NULL DEFAULT false,
    "hire_date" DATE,
    "timezone" TEXT,
    "deleted_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "credentials" (
    "user_id" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "password_updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "credentials_pkey" PRIMARY KEY ("user_id")
);

-- CreateTable
CREATE TABLE "accounts" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "provider_account_id" TEXT NOT NULL,
    "refresh_token" TEXT,
    "access_token" TEXT,
    "expires_at" INTEGER,
    "token_type" TEXT,
    "scope" TEXT,
    "id_token" TEXT,
    "session_state" TEXT,

    CONSTRAINT "accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sessions" (
    "id" TEXT NOT NULL,
    "session_token" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "expires" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "verification_tokens" (
    "identifier" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "expires" TIMESTAMP(3) NOT NULL
);

-- CreateTable
CREATE TABLE "user_scopes" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "site_id" TEXT NOT NULL,
    "lob_id" TEXT,
    "team_id" TEXT,
    "lob_key" TEXT NOT NULL,
    "team_key" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_scopes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bucket_rules" (
    "id" TEXT NOT NULL,
    "site_id" TEXT NOT NULL,
    "lob_id" TEXT,
    "scope_key" TEXT NOT NULL,
    "bucket" "shift_bucket" NOT NULL,
    "shift_start_from_minute" INTEGER NOT NULL,
    "shift_start_to_minute" INTEGER NOT NULL,
    "coverage_start_minute" INTEGER NOT NULL,
    "coverage_end_minute" INTEGER NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "bucket_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "leave_types" (
    "id" TEXT NOT NULL,
    "site_id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "paid" BOOLEAN NOT NULL DEFAULT true,
    "requires_allocation" BOOLEAN NOT NULL DEFAULT true,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "color" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "leave_types_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "leave_policies" (
    "id" TEXT NOT NULL,
    "site_id" TEXT NOT NULL,
    "lob_id" TEXT,
    "scope_key" TEXT NOT NULL,
    "leave_type_id" TEXT NOT NULL,
    "min_notice_days" INTEGER NOT NULL DEFAULT 3,
    "max_consecutive_days" INTEGER,
    "max_per_month" INTEGER,
    "auto_approve" BOOLEAN NOT NULL DEFAULT false,
    "waitlist_enabled" BOOLEAN NOT NULL DEFAULT true,
    "allow_on_rdo" BOOLEAN NOT NULL DEFAULT false,
    "allow_on_holiday" BOOLEAN NOT NULL DEFAULT false,
    "priority_by_seniority" BOOLEAN NOT NULL DEFAULT false,
    "max_on_leave_per_team_bucket" INTEGER,
    "max_team_leads_on_leave_per_bucket" INTEGER,
    "approval_sla_hours" INTEGER NOT NULL DEFAULT 24,
    "escalation_hours" INTEGER NOT NULL DEFAULT 48,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "leave_policies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "peak_season_windows" (
    "id" TEXT NOT NULL,
    "site_id" TEXT NOT NULL,
    "lob_id" TEXT,
    "scope_key" TEXT NOT NULL,
    "leave_type_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "starts_on" DATE NOT NULL,
    "ends_on" DATE NOT NULL,
    "max_consecutive_days" INTEGER,
    "max_per_month" INTEGER,
    "min_notice_days" INTEGER,
    "priority_by_seniority" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "peak_season_windows_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "accrual_rules" (
    "id" TEXT NOT NULL,
    "site_id" TEXT NOT NULL,
    "lob_id" TEXT,
    "scope_key" TEXT NOT NULL,
    "leave_type_id" TEXT NOT NULL,
    "amount_per_month" DECIMAL(6,2) NOT NULL,
    "accrual_day_of_month" INTEGER NOT NULL DEFAULT 1,
    "max_balance" DECIMAL(8,2),
    "prorate_on_hire" BOOLEAN NOT NULL DEFAULT true,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "accrual_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "leave_balances" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "leave_type_id" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "accrued" DECIMAL(8,2) NOT NULL DEFAULT 0,
    "used" DECIMAL(8,2) NOT NULL DEFAULT 0,
    "pending" DECIMAL(8,2) NOT NULL DEFAULT 0,
    "adjustment" DECIMAL(8,2) NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "leave_balances_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "leave_balance_ledger" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "leave_type_id" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "delta" DECIMAL(8,2) NOT NULL,
    "reason" "balance_ledger_reason" NOT NULL,
    "note" TEXT,
    "balance_after" DECIMAL(8,2),
    "actor_id" TEXT,
    "request_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "leave_balance_ledger_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "blackout_dates" (
    "id" TEXT NOT NULL,
    "site_id" TEXT NOT NULL,
    "lob_id" TEXT,
    "scope_key" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "reason" TEXT NOT NULL,
    "created_by_id" TEXT NOT NULL,
    "deleted_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "blackout_dates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "holidays" (
    "id" TEXT NOT NULL,
    "site_id" TEXT NOT NULL,
    "lob_id" TEXT,
    "scope_key" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "name" TEXT NOT NULL,
    "created_by_id" TEXT NOT NULL,
    "deleted_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "holidays_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "upload_batches" (
    "id" TEXT NOT NULL,
    "kind" "upload_kind" NOT NULL,
    "status" "upload_status" NOT NULL DEFAULT 'PENDING',
    "site_id" TEXT NOT NULL,
    "lob_id" TEXT,
    "file_name" TEXT NOT NULL,
    "storage_key" TEXT,
    "content_type" TEXT,
    "byte_size" INTEGER,
    "checksum_sha256" TEXT,
    "uploaded_by_id" TEXT NOT NULL,
    "supersedes_batch_id" TEXT,
    "row_count" INTEGER NOT NULL DEFAULT 0,
    "error_count" INTEGER NOT NULL DEFAULT 0,
    "error_report" JSONB,
    "committed_at" TIMESTAMP(3),
    "rolled_back_at" TIMESTAMP(3),
    "rejected_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "upload_batches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "upload_batch_rows" (
    "id" TEXT NOT NULL,
    "batch_id" TEXT NOT NULL,
    "row_number" INTEGER NOT NULL,
    "raw" JSONB NOT NULL,
    "status" "upload_row_status" NOT NULL,
    "messages" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "upload_batch_rows_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shift_assignments" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "site_id" TEXT NOT NULL,
    "lob_id" TEXT NOT NULL,
    "team_id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "shift_start" TIMESTAMP(3),
    "shift_end" TIMESTAMP(3),
    "shift_type" "shift_type" NOT NULL,
    "bucket" "shift_bucket" NOT NULL DEFAULT 'NONE',
    "source" "shift_source" NOT NULL,
    "upload_batch_id" TEXT,
    "notes" TEXT,
    "voided_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "shift_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shift_assignment_revisions" (
    "id" TEXT NOT NULL,
    "assignment_id" TEXT NOT NULL,
    "batch_id" TEXT,
    "actor_id" TEXT,
    "action" TEXT NOT NULL,
    "before" JSONB,
    "after" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "shift_assignment_revisions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "over_under_entries" (
    "id" TEXT NOT NULL,
    "batch_id" TEXT NOT NULL,
    "site_id" TEXT NOT NULL,
    "lob_id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "interval_start_minute" INTEGER NOT NULL,
    "interval_end_minute" INTEGER NOT NULL,
    "required" DECIMAL(8,2) NOT NULL,
    "scheduled" DECIMAL(8,2) NOT NULL,
    "variance" DECIMAL(8,2) NOT NULL,
    "derived_bucket" "shift_bucket" NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "over_under_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "staffing_activations" (
    "id" TEXT NOT NULL,
    "site_id" TEXT NOT NULL,
    "lob_id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "batch_id" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT false,
    "activated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deactivated_at" TIMESTAMP(3),

    CONSTRAINT "staffing_activations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "daily_vl_allocations" (
    "id" TEXT NOT NULL,
    "site_id" TEXT NOT NULL,
    "lob_id" TEXT NOT NULL,
    "leave_type_id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "total_slots" INTEGER NOT NULL,
    "opener_slots" INTEGER NOT NULL DEFAULT 0,
    "mid_slots" INTEGER NOT NULL DEFAULT 0,
    "closer_slots" INTEGER NOT NULL DEFAULT 0,
    "opener_used" INTEGER NOT NULL DEFAULT 0,
    "mid_used" INTEGER NOT NULL DEFAULT 0,
    "closer_used" INTEGER NOT NULL DEFAULT 0,
    "opener_reserved" INTEGER NOT NULL DEFAULT 0,
    "mid_reserved" INTEGER NOT NULL DEFAULT 0,
    "closer_reserved" INTEGER NOT NULL DEFAULT 0,
    "shortfall" INTEGER NOT NULL DEFAULT 0,
    "over_allocated_by" INTEGER NOT NULL DEFAULT 0,
    "understaffed" BOOLEAN NOT NULL DEFAULT false,
    "mode" "allocation_mode" NOT NULL DEFAULT 'AUTO',
    "strategy" TEXT NOT NULL DEFAULT 'LARGEST_REMAINDER_V1',
    "explanation" JSONB,
    "source_batch_id" TEXT,
    "overridden_by_id" TEXT,
    "override_reason" TEXT,
    "overridden_at" TIMESTAMP(3),
    "locked_at" TIMESTAMP(3),
    "locked_by_id" TEXT,
    "published_at" TIMESTAMP(3),
    "last_computed_at" TIMESTAMP(3),
    "version" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "daily_vl_allocations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "leave_requests" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "site_id" TEXT NOT NULL,
    "lob_id" TEXT NOT NULL,
    "team_id" TEXT NOT NULL,
    "leave_type_id" TEXT NOT NULL,
    "status" "leave_request_status" NOT NULL,
    "reason" TEXT,
    "decision_by_id" TEXT,
    "decision_note" TEXT,
    "decision_at" TIMESTAMP(3),
    "auto_approved" BOOLEAN NOT NULL DEFAULT false,
    "idempotency_key" TEXT,
    "policy_snapshot" JSONB,
    "submitted_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sla_due_at" TIMESTAMP(3),
    "reminded_at" TIMESTAMP(3),
    "escalated_at" TIMESTAMP(3),
    "expires_at" TIMESTAMP(3),
    "cancelled_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "leave_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "leave_request_dates" (
    "id" TEXT NOT NULL,
    "request_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "site_id" TEXT NOT NULL,
    "lob_id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "bucket" "shift_bucket" NOT NULL,
    "allocation_id" TEXT NOT NULL,
    "status" "leave_request_status" NOT NULL,
    "queued_at" TIMESTAMP(3),
    "waitlist_position" INTEGER,
    "released_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "leave_request_dates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shift_swap_requests" (
    "id" TEXT NOT NULL,
    "site_id" TEXT NOT NULL,
    "lob_id" TEXT NOT NULL,
    "kind" "swap_kind" NOT NULL,
    "requester_id" TEXT NOT NULL,
    "counterpart_id" TEXT NOT NULL,
    "requester_assignment_id" TEXT NOT NULL,
    "counterpart_assignment_id" TEXT NOT NULL,
    "status" "swap_status" NOT NULL DEFAULT 'PENDING',
    "reason" TEXT,
    "decision_by_id" TEXT,
    "decision_note" TEXT,
    "decision_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "shift_swap_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "swap_assignment_holds" (
    "assignment_id" TEXT NOT NULL,
    "swap_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "swap_assignment_holds_pkey" PRIMARY KEY ("assignment_id")
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "channel" "notification_channel" NOT NULL,
    "template" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "status" "notification_status" NOT NULL DEFAULT 'QUEUED',
    "idempotency_key" TEXT NOT NULL,
    "entity_type" TEXT,
    "entity_id" TEXT,
    "to_email" TEXT,
    "used_personal_email" BOOLEAN,
    "resend_message_id" TEXT,
    "sent_at" TIMESTAMP(3),
    "delivered_at" TIMESTAMP(3),
    "read_at" TIMESTAMP(3),
    "error" TEXT,
    "attempt_count" INTEGER NOT NULL DEFAULT 0,
    "next_retry_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notification_preferences" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "email_enabled" BOOLEAN NOT NULL DEFAULT true,
    "in_app_enabled" BOOLEAN NOT NULL DEFAULT true,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "notification_preferences_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "email_templates" (
    "id" TEXT NOT NULL,
    "site_id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "preheader" TEXT,
    "intro_md" TEXT,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "updated_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "email_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "resend_webhook_events" (
    "id" TEXT NOT NULL,
    "event_id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "resend_message_id" TEXT,
    "error_summary" TEXT,
    "processed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "resend_webhook_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" TEXT NOT NULL,
    "actor_id" TEXT,
    "actor_role" "role",
    "action" TEXT NOT NULL,
    "entity_type" TEXT NOT NULL,
    "entity_id" TEXT NOT NULL,
    "site_id" TEXT,
    "lob_id" TEXT,
    "reason" TEXT,
    "before" JSONB,
    "after" JSONB,
    "ip" TEXT,
    "user_agent" TEXT,
    "request_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "system_settings" (
    "id" TEXT NOT NULL,
    "site_id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updated_by_id" TEXT,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "system_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "calendar_feed_tokens" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "token_hash" TEXT NOT NULL,
    "last_used_at" TIMESTAMP(3),
    "revoked_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "calendar_feed_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rate_limit_buckets" (
    "key" TEXT NOT NULL,
    "window_start" TIMESTAMP(3) NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "rate_limit_buckets_pkey" PRIMARY KEY ("key","window_start")
);

-- CreateIndex
CREATE UNIQUE INDEX "sites_code_key" ON "sites"("code");

-- CreateIndex
CREATE INDEX "lobs_site_id_idx" ON "lobs"("site_id");

-- CreateIndex
CREATE UNIQUE INDEX "lobs_site_code_key" ON "lobs"("site_id", "code");

-- CreateIndex
CREATE INDEX "teams_site_id_idx" ON "teams"("site_id");

-- CreateIndex
CREATE INDEX "teams_lob_id_idx" ON "teams"("lob_id");

-- CreateIndex
CREATE UNIQUE INDEX "teams_lob_code_key" ON "teams"("lob_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "users_work_email_key" ON "users"("work_email");

-- CreateIndex
CREATE UNIQUE INDEX "users_personal_email_key" ON "users"("personal_email");

-- CreateIndex
CREATE INDEX "users_site_role_status_idx" ON "users"("site_id", "role", "status");

-- CreateIndex
CREATE INDEX "users_lob_team_idx" ON "users"("lob_id", "team_id");

-- CreateIndex
CREATE INDEX "users_supervisor_idx" ON "users"("supervisor_id");

-- CreateIndex
CREATE UNIQUE INDEX "users_site_employee_key" ON "users"("site_id", "employee_id");

-- CreateIndex
CREATE INDEX "accounts_user_id_idx" ON "accounts"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "accounts_provider_account_key" ON "accounts"("provider", "provider_account_id");

-- CreateIndex
CREATE UNIQUE INDEX "sessions_session_token_key" ON "sessions"("session_token");

-- CreateIndex
CREATE INDEX "sessions_user_id_idx" ON "sessions"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "verification_tokens_token_key" ON "verification_tokens"("token");

-- CreateIndex
CREATE UNIQUE INDEX "verification_tokens_identifier_token_key" ON "verification_tokens"("identifier", "token");

-- CreateIndex
CREATE INDEX "user_scopes_target_idx" ON "user_scopes"("site_id", "lob_id", "team_id");

-- CreateIndex
CREATE UNIQUE INDEX "user_scopes_scope_key" ON "user_scopes"("user_id", "site_id", "lob_key", "team_key");

-- CreateIndex
CREATE INDEX "bucket_rules_lookup_idx" ON "bucket_rules"("site_id", "lob_id", "active");

-- CreateIndex
CREATE UNIQUE INDEX "bucket_rules_one_active" ON "bucket_rules"("site_id", "scope_key", "bucket") WHERE (active = true AND bucket <> 'NONE'::"shift_bucket");

-- CreateIndex
CREATE UNIQUE INDEX "leave_types_site_code_key" ON "leave_types"("site_id", "code");

-- CreateIndex
CREATE INDEX "leave_policies_type_idx" ON "leave_policies"("leave_type_id");

-- CreateIndex
CREATE UNIQUE INDEX "leave_policies_one_active" ON "leave_policies"("site_id", "scope_key", "leave_type_id") WHERE (active = true);

-- CreateIndex
CREATE INDEX "peak_seasons_window_idx" ON "peak_season_windows"("site_id", "leave_type_id", "starts_on", "ends_on");

-- CreateIndex
CREATE UNIQUE INDEX "accrual_rules_one_active" ON "accrual_rules"("site_id", "scope_key", "leave_type_id") WHERE (active = true);

-- CreateIndex
CREATE UNIQUE INDEX "leave_balances_user_type_year_key" ON "leave_balances"("user_id", "leave_type_id", "year");

-- CreateIndex
CREATE INDEX "leave_ledger_user_idx" ON "leave_balance_ledger"("user_id", "leave_type_id", "year", "created_at");

-- CreateIndex
CREATE INDEX "leave_ledger_request_idx" ON "leave_balance_ledger"("request_id");

-- CreateIndex
CREATE INDEX "blackouts_site_date_idx" ON "blackout_dates"("site_id", "date");

-- CreateIndex
CREATE UNIQUE INDEX "blackouts_one_live" ON "blackout_dates"("site_id", "scope_key", "date") WHERE (deleted_at IS NULL);

-- CreateIndex
CREATE INDEX "holidays_site_date_idx" ON "holidays"("site_id", "date");

-- CreateIndex
CREATE UNIQUE INDEX "holidays_one_live" ON "holidays"("site_id", "scope_key", "date") WHERE (deleted_at IS NULL);

-- CreateIndex
CREATE INDEX "upload_batches_site_kind_idx" ON "upload_batches"("site_id", "kind", "status", "created_at");

-- CreateIndex
CREATE INDEX "upload_batches_uploader_idx" ON "upload_batches"("uploaded_by_id", "created_at");

-- CreateIndex
CREATE INDEX "upload_batch_rows_status_idx" ON "upload_batch_rows"("batch_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "upload_batch_rows_batch_row_key" ON "upload_batch_rows"("batch_id", "row_number");

-- CreateIndex
CREATE INDEX "shifts_lob_date_bucket_idx" ON "shift_assignments"("lob_id", "date", "bucket");

-- CreateIndex
CREATE INDEX "shifts_site_date_idx" ON "shift_assignments"("site_id", "date");

-- CreateIndex
CREATE INDEX "shifts_team_date_idx" ON "shift_assignments"("team_id", "date");

-- CreateIndex
CREATE INDEX "shifts_batch_idx" ON "shift_assignments"("upload_batch_id");

-- CreateIndex
CREATE UNIQUE INDEX "shift_one_live_user_date" ON "shift_assignments"("user_id", "date") WHERE (voided_at IS NULL);

-- CreateIndex
CREATE INDEX "shift_revisions_assignment_idx" ON "shift_assignment_revisions"("assignment_id", "created_at");

-- CreateIndex
CREATE INDEX "shift_revisions_batch_idx" ON "shift_assignment_revisions"("batch_id");

-- CreateIndex
CREATE INDEX "over_under_lob_date_bucket_idx" ON "over_under_entries"("lob_id", "date", "derived_bucket");

-- CreateIndex
CREATE UNIQUE INDEX "over_under_batch_interval_key" ON "over_under_entries"("batch_id", "lob_id", "date", "interval_start_minute");

-- CreateIndex
CREATE INDEX "staffing_batch_idx" ON "staffing_activations"("batch_id");

-- CreateIndex
CREATE INDEX "staffing_lob_date_idx" ON "staffing_activations"("lob_id", "date", "active");

-- CreateIndex
CREATE UNIQUE INDEX "staffing_one_active_lob_date" ON "staffing_activations"("lob_id", "date") WHERE (active = true);

-- CreateIndex
CREATE INDEX "daily_vl_site_date_idx" ON "daily_vl_allocations"("site_id", "date");

-- CreateIndex
CREATE INDEX "daily_vl_date_mode_idx" ON "daily_vl_allocations"("date", "mode");

-- CreateIndex
CREATE INDEX "daily_vl_understaffed_idx" ON "daily_vl_allocations"("date", "understaffed");

-- CreateIndex
CREATE UNIQUE INDEX "daily_vl_lob_type_date_key" ON "daily_vl_allocations"("lob_id", "leave_type_id", "date");

-- CreateIndex
CREATE UNIQUE INDEX "leave_requests_idempotency_key_key" ON "leave_requests"("idempotency_key");

-- CreateIndex
CREATE INDEX "leave_requests_user_status_idx" ON "leave_requests"("user_id", "status", "submitted_at");

-- CreateIndex
CREATE INDEX "leave_requests_lob_status_idx" ON "leave_requests"("lob_id", "status", "submitted_at");

-- CreateIndex
CREATE INDEX "leave_requests_sla_idx" ON "leave_requests"("status", "sla_due_at");

-- CreateIndex
CREATE INDEX "leave_requests_site_status_idx" ON "leave_requests"("site_id", "status");

-- CreateIndex
CREATE INDEX "leave_dates_waitlist_idx" ON "leave_request_dates"("lob_id", "date", "bucket", "status", "queued_at");

-- CreateIndex
CREATE INDEX "leave_dates_allocation_idx" ON "leave_request_dates"("allocation_id");

-- CreateIndex
CREATE UNIQUE INDEX "leave_request_dates_request_date_key" ON "leave_request_dates"("request_id", "date");

-- CreateIndex
CREATE UNIQUE INDEX "leave_dates_one_active_user_day" ON "leave_request_dates"("user_id", "date") WHERE (status IN ('PENDING', 'APPROVED', 'WAITLISTED'));

-- CreateIndex
CREATE INDEX "swaps_lob_status_idx" ON "shift_swap_requests"("lob_id", "status", "created_at");

-- CreateIndex
CREATE INDEX "swaps_requester_idx" ON "shift_swap_requests"("requester_id", "status");

-- CreateIndex
CREATE INDEX "swaps_counterpart_idx" ON "shift_swap_requests"("counterpart_id", "status");

-- CreateIndex
CREATE INDEX "swap_holds_swap_idx" ON "swap_assignment_holds"("swap_id");

-- CreateIndex
CREATE UNIQUE INDEX "notifications_idempotency_key_key" ON "notifications"("idempotency_key");

-- CreateIndex
CREATE INDEX "notifications_user_idx" ON "notifications"("user_id", "channel", "created_at");

-- CreateIndex
CREATE INDEX "notifications_retry_idx" ON "notifications"("status", "next_retry_at");

-- CreateIndex
CREATE INDEX "notifications_resend_idx" ON "notifications"("resend_message_id");

-- CreateIndex
CREATE INDEX "notifications_entity_idx" ON "notifications"("entity_type", "entity_id", "template");

-- CreateIndex
CREATE UNIQUE INDEX "notification_prefs_user_category_key" ON "notification_preferences"("user_id", "category");

-- CreateIndex
CREATE UNIQUE INDEX "email_templates_site_key" ON "email_templates"("site_id", "key");

-- CreateIndex
CREATE UNIQUE INDEX "resend_webhook_events_event_id_key" ON "resend_webhook_events"("event_id");

-- CreateIndex
CREATE INDEX "resend_events_message_idx" ON "resend_webhook_events"("resend_message_id");

-- CreateIndex
CREATE INDEX "audit_entity_idx" ON "audit_logs"("entity_type", "entity_id", "created_at");

-- CreateIndex
CREATE INDEX "audit_actor_idx" ON "audit_logs"("actor_id", "created_at");

-- CreateIndex
CREATE INDEX "audit_site_idx" ON "audit_logs"("site_id", "created_at");

-- CreateIndex
CREATE INDEX "audit_action_idx" ON "audit_logs"("action", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "system_settings_site_key" ON "system_settings"("site_id", "key");

-- CreateIndex
CREATE UNIQUE INDEX "calendar_feed_tokens_token_hash_key" ON "calendar_feed_tokens"("token_hash");

-- CreateIndex
CREATE UNIQUE INDEX "calendar_feed_one_active" ON "calendar_feed_tokens"("user_id") WHERE (revoked_at IS NULL);

-- AddForeignKey
ALTER TABLE "lobs" ADD CONSTRAINT "lobs_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "sites"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "teams" ADD CONSTRAINT "teams_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "sites"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "teams" ADD CONSTRAINT "teams_lob_id_fkey" FOREIGN KEY ("lob_id") REFERENCES "lobs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "sites"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_lob_id_fkey" FOREIGN KEY ("lob_id") REFERENCES "lobs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_supervisor_id_fkey" FOREIGN KEY ("supervisor_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "credentials" ADD CONSTRAINT "credentials_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_scopes" ADD CONSTRAINT "user_scopes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_scopes" ADD CONSTRAINT "user_scopes_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "sites"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_scopes" ADD CONSTRAINT "user_scopes_lob_id_fkey" FOREIGN KEY ("lob_id") REFERENCES "lobs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_scopes" ADD CONSTRAINT "user_scopes_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bucket_rules" ADD CONSTRAINT "bucket_rules_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "sites"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bucket_rules" ADD CONSTRAINT "bucket_rules_lob_id_fkey" FOREIGN KEY ("lob_id") REFERENCES "lobs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leave_types" ADD CONSTRAINT "leave_types_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "sites"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leave_policies" ADD CONSTRAINT "leave_policies_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "sites"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leave_policies" ADD CONSTRAINT "leave_policies_lob_id_fkey" FOREIGN KEY ("lob_id") REFERENCES "lobs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leave_policies" ADD CONSTRAINT "leave_policies_leave_type_id_fkey" FOREIGN KEY ("leave_type_id") REFERENCES "leave_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "peak_season_windows" ADD CONSTRAINT "peak_season_windows_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "sites"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "peak_season_windows" ADD CONSTRAINT "peak_season_windows_lob_id_fkey" FOREIGN KEY ("lob_id") REFERENCES "lobs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "peak_season_windows" ADD CONSTRAINT "peak_season_windows_leave_type_id_fkey" FOREIGN KEY ("leave_type_id") REFERENCES "leave_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "accrual_rules" ADD CONSTRAINT "accrual_rules_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "sites"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "accrual_rules" ADD CONSTRAINT "accrual_rules_lob_id_fkey" FOREIGN KEY ("lob_id") REFERENCES "lobs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "accrual_rules" ADD CONSTRAINT "accrual_rules_leave_type_id_fkey" FOREIGN KEY ("leave_type_id") REFERENCES "leave_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leave_balances" ADD CONSTRAINT "leave_balances_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leave_balances" ADD CONSTRAINT "leave_balances_leave_type_id_fkey" FOREIGN KEY ("leave_type_id") REFERENCES "leave_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leave_balance_ledger" ADD CONSTRAINT "leave_balance_ledger_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leave_balance_ledger" ADD CONSTRAINT "leave_balance_ledger_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leave_balance_ledger" ADD CONSTRAINT "leave_balance_ledger_leave_type_id_fkey" FOREIGN KEY ("leave_type_id") REFERENCES "leave_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leave_balance_ledger" ADD CONSTRAINT "leave_balance_ledger_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "leave_requests"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "blackout_dates" ADD CONSTRAINT "blackout_dates_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "sites"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "blackout_dates" ADD CONSTRAINT "blackout_dates_lob_id_fkey" FOREIGN KEY ("lob_id") REFERENCES "lobs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "blackout_dates" ADD CONSTRAINT "blackout_dates_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "holidays" ADD CONSTRAINT "holidays_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "sites"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "holidays" ADD CONSTRAINT "holidays_lob_id_fkey" FOREIGN KEY ("lob_id") REFERENCES "lobs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "holidays" ADD CONSTRAINT "holidays_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "upload_batches" ADD CONSTRAINT "upload_batches_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "sites"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "upload_batches" ADD CONSTRAINT "upload_batches_lob_id_fkey" FOREIGN KEY ("lob_id") REFERENCES "lobs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "upload_batches" ADD CONSTRAINT "upload_batches_uploaded_by_id_fkey" FOREIGN KEY ("uploaded_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "upload_batches" ADD CONSTRAINT "upload_batches_supersedes_batch_id_fkey" FOREIGN KEY ("supersedes_batch_id") REFERENCES "upload_batches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "upload_batch_rows" ADD CONSTRAINT "upload_batch_rows_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "upload_batches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shift_assignments" ADD CONSTRAINT "shift_assignments_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shift_assignments" ADD CONSTRAINT "shift_assignments_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "sites"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shift_assignments" ADD CONSTRAINT "shift_assignments_lob_id_fkey" FOREIGN KEY ("lob_id") REFERENCES "lobs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shift_assignments" ADD CONSTRAINT "shift_assignments_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shift_assignments" ADD CONSTRAINT "shift_assignments_upload_batch_id_fkey" FOREIGN KEY ("upload_batch_id") REFERENCES "upload_batches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shift_assignment_revisions" ADD CONSTRAINT "shift_assignment_revisions_assignment_id_fkey" FOREIGN KEY ("assignment_id") REFERENCES "shift_assignments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shift_assignment_revisions" ADD CONSTRAINT "shift_assignment_revisions_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "upload_batches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shift_assignment_revisions" ADD CONSTRAINT "shift_assignment_revisions_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "over_under_entries" ADD CONSTRAINT "over_under_entries_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "upload_batches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "over_under_entries" ADD CONSTRAINT "over_under_entries_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "sites"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "over_under_entries" ADD CONSTRAINT "over_under_entries_lob_id_fkey" FOREIGN KEY ("lob_id") REFERENCES "lobs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staffing_activations" ADD CONSTRAINT "staffing_activations_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "sites"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staffing_activations" ADD CONSTRAINT "staffing_activations_lob_id_fkey" FOREIGN KEY ("lob_id") REFERENCES "lobs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staffing_activations" ADD CONSTRAINT "staffing_activations_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "upload_batches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "daily_vl_allocations" ADD CONSTRAINT "daily_vl_allocations_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "sites"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "daily_vl_allocations" ADD CONSTRAINT "daily_vl_allocations_lob_id_fkey" FOREIGN KEY ("lob_id") REFERENCES "lobs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "daily_vl_allocations" ADD CONSTRAINT "daily_vl_allocations_leave_type_id_fkey" FOREIGN KEY ("leave_type_id") REFERENCES "leave_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "daily_vl_allocations" ADD CONSTRAINT "daily_vl_allocations_source_batch_id_fkey" FOREIGN KEY ("source_batch_id") REFERENCES "upload_batches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "daily_vl_allocations" ADD CONSTRAINT "daily_vl_allocations_overridden_by_id_fkey" FOREIGN KEY ("overridden_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "daily_vl_allocations" ADD CONSTRAINT "daily_vl_allocations_locked_by_id_fkey" FOREIGN KEY ("locked_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leave_requests" ADD CONSTRAINT "leave_requests_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leave_requests" ADD CONSTRAINT "leave_requests_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "sites"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leave_requests" ADD CONSTRAINT "leave_requests_lob_id_fkey" FOREIGN KEY ("lob_id") REFERENCES "lobs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leave_requests" ADD CONSTRAINT "leave_requests_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leave_requests" ADD CONSTRAINT "leave_requests_leave_type_id_fkey" FOREIGN KEY ("leave_type_id") REFERENCES "leave_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leave_requests" ADD CONSTRAINT "leave_requests_decision_by_id_fkey" FOREIGN KEY ("decision_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leave_request_dates" ADD CONSTRAINT "leave_request_dates_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "leave_requests"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leave_request_dates" ADD CONSTRAINT "leave_request_dates_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leave_request_dates" ADD CONSTRAINT "leave_request_dates_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "sites"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leave_request_dates" ADD CONSTRAINT "leave_request_dates_allocation_id_fkey" FOREIGN KEY ("allocation_id") REFERENCES "daily_vl_allocations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shift_swap_requests" ADD CONSTRAINT "shift_swap_requests_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "sites"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shift_swap_requests" ADD CONSTRAINT "shift_swap_requests_lob_id_fkey" FOREIGN KEY ("lob_id") REFERENCES "lobs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shift_swap_requests" ADD CONSTRAINT "shift_swap_requests_requester_id_fkey" FOREIGN KEY ("requester_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shift_swap_requests" ADD CONSTRAINT "shift_swap_requests_counterpart_id_fkey" FOREIGN KEY ("counterpart_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shift_swap_requests" ADD CONSTRAINT "shift_swap_requests_decision_by_id_fkey" FOREIGN KEY ("decision_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shift_swap_requests" ADD CONSTRAINT "shift_swap_requests_requester_assignment_id_fkey" FOREIGN KEY ("requester_assignment_id") REFERENCES "shift_assignments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shift_swap_requests" ADD CONSTRAINT "shift_swap_requests_counterpart_assignment_id_fkey" FOREIGN KEY ("counterpart_assignment_id") REFERENCES "shift_assignments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "swap_assignment_holds" ADD CONSTRAINT "swap_assignment_holds_assignment_id_fkey" FOREIGN KEY ("assignment_id") REFERENCES "shift_assignments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "swap_assignment_holds" ADD CONSTRAINT "swap_assignment_holds_swap_id_fkey" FOREIGN KEY ("swap_id") REFERENCES "shift_swap_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_preferences" ADD CONSTRAINT "notification_preferences_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "email_templates" ADD CONSTRAINT "email_templates_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "sites"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "email_templates" ADD CONSTRAINT "email_templates_updated_by_id_fkey" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "sites"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "system_settings" ADD CONSTRAINT "system_settings_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "sites"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "system_settings" ADD CONSTRAINT "system_settings_updated_by_id_fkey" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "calendar_feed_tokens" ADD CONSTRAINT "calendar_feed_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Scope keys stay aligned with nullable LOB and team foreign keys.
CREATE OR REPLACE FUNCTION wfm_sync_scope_key() RETURNS trigger AS $$
BEGIN
  IF TG_TABLE_NAME = 'user_scopes' THEN
    NEW.lob_key := COALESCE(NEW.lob_id, '');
    NEW.team_key := COALESCE(NEW.team_id, '');
  ELSE
    NEW.scope_key := COALESCE(NEW.lob_id, '');
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER wfm_scope_key BEFORE INSERT OR UPDATE ON bucket_rules
FOR EACH ROW EXECUTE FUNCTION wfm_sync_scope_key();
CREATE TRIGGER wfm_scope_key BEFORE INSERT OR UPDATE ON leave_policies
FOR EACH ROW EXECUTE FUNCTION wfm_sync_scope_key();
CREATE TRIGGER wfm_scope_key BEFORE INSERT OR UPDATE ON peak_season_windows
FOR EACH ROW EXECUTE FUNCTION wfm_sync_scope_key();
CREATE TRIGGER wfm_scope_key BEFORE INSERT OR UPDATE ON accrual_rules
FOR EACH ROW EXECUTE FUNCTION wfm_sync_scope_key();
CREATE TRIGGER wfm_scope_key BEFORE INSERT OR UPDATE ON blackout_dates
FOR EACH ROW EXECUTE FUNCTION wfm_sync_scope_key();
CREATE TRIGGER wfm_scope_key BEFORE INSERT OR UPDATE ON holidays
FOR EACH ROW EXECUTE FUNCTION wfm_sync_scope_key();
CREATE TRIGGER wfm_scope_key BEFORE INSERT OR UPDATE ON user_scopes
FOR EACH ROW EXECUTE FUNCTION wfm_sync_scope_key();

ALTER TABLE "daily_vl_allocations" ADD CONSTRAINT "daily_vl_nonnegative" CHECK (
  total_slots >= 0 AND opener_slots >= 0 AND mid_slots >= 0 AND closer_slots >= 0
  AND opener_used >= 0 AND mid_used >= 0 AND closer_used >= 0
  AND opener_reserved >= 0 AND mid_reserved >= 0 AND closer_reserved >= 0
  AND shortfall >= 0 AND over_allocated_by >= 0
);

ALTER TABLE "bucket_rules" ADD CONSTRAINT "bucket_rules_window" CHECK (
  bucket <> 'NONE'::"shift_bucket"
  AND shift_start_from_minute >= 0 AND shift_start_to_minute <= 1440
  AND shift_start_from_minute < shift_start_to_minute
  AND coverage_start_minute >= 0 AND coverage_end_minute <= 1440
  AND coverage_start_minute < coverage_end_minute
);

ALTER TABLE "accrual_rules" ADD CONSTRAINT "accrual_day_check" CHECK (
  accrual_day_of_month BETWEEN 1 AND 28
);

ALTER TABLE "over_under_entries" ADD CONSTRAINT "over_under_interval_check" CHECK (
  interval_start_minute >= 0 AND interval_end_minute <= 1440
  AND interval_start_minute < interval_end_minute
);
