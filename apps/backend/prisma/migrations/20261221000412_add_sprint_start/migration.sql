-- CreateEnum
CREATE TYPE "sprint_issue_outcome" AS ENUM ('done', 'carried_over', 'removed');

-- CreateTable
CREATE TABLE "sprint_issues" (
    "sprint_id" UUID NOT NULL,
    "issue_id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "added_at" TIMESTAMPTZ NOT NULL,
    "removed_at" TIMESTAMPTZ,
    "committed" BOOLEAN NOT NULL,
    "points_at_add" INTEGER,
    "outcome" "sprint_issue_outcome",

    CONSTRAINT "sprint_issues_pkey" PRIMARY KEY ("sprint_id","issue_id")
);

-- CreateIndex
CREATE INDEX "sprint_issues_issue_id_idx" ON "sprint_issues"("issue_id");

-- AddForeignKey
ALTER TABLE "sprint_issues" ADD CONSTRAINT "sprint_issues_sprint_id_fkey" FOREIGN KEY ("sprint_id") REFERENCES "sprints"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sprint_issues" ADD CONSTRAINT "sprint_issues_issue_id_fkey" FOREIGN KEY ("issue_id") REFERENCES "issues"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Prisma does not describe partial indexes in schema.prisma, so this one is added by hand.
-- A project has at most one active sprint.
CREATE UNIQUE INDEX "sprints_one_active_per_project" ON "sprints"("project_id") WHERE "status" = 'active';
