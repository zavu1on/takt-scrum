-- AlterTable
ALTER TABLE "issues" ADD COLUMN     "blocked_by_issue_id" UUID,
ADD COLUMN     "blocked_reason" TEXT,
ADD COLUMN     "deleted_at" TIMESTAMPTZ,
ADD COLUMN     "is_blocked" BOOLEAN NOT NULL DEFAULT false;

-- CreateIndex
CREATE INDEX "issues_blocked_by_issue_id_idx" ON "issues"("blocked_by_issue_id");

-- AddForeignKey
ALTER TABLE "issues" ADD CONSTRAINT "issues_organization_id_blocked_by_issue_id_fkey" FOREIGN KEY ("organization_id", "blocked_by_issue_id") REFERENCES "issues"("organization_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- A blocked issue always has a reason; an unblocked one has neither a reason nor a blocking issue.
ALTER TABLE "issues" ADD CONSTRAINT "issues_blocked_check" CHECK (
  ("is_blocked" AND "blocked_reason" IS NOT NULL)
  OR (NOT "is_blocked" AND "blocked_reason" IS NULL AND "blocked_by_issue_id" IS NULL)
);
