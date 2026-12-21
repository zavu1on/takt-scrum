-- AlterTable
ALTER TABLE "issues" ADD COLUMN     "completed_at" TIMESTAMPTZ;

-- Issues that were done before the column existed get their last change as the completion time.
UPDATE "issues" SET "completed_at" = "updated_at" WHERE "status" = 'done';

-- Catches a write that bypasses the aggregate: done issues have a completion time, others do not.
ALTER TABLE "issues" ADD CONSTRAINT "issues_completed_at_matches_status" CHECK (("status" = 'done') = ("completed_at" IS NOT NULL));
