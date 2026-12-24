-- CreateEnum
CREATE TYPE "sprint_scope_change_kind" AS ENUM ('added', 'removed', 'estimate_changed');

-- CreateTable
CREATE TABLE "sprint_scope_changes" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "sprint_id" UUID NOT NULL,
    "issue_id" UUID NOT NULL,
    "actor_id" UUID NOT NULL,
    "kind" "sprint_scope_change_kind" NOT NULL,
    "points_before" INTEGER,
    "points_after" INTEGER,
    "occurred_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "sprint_scope_changes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "sprint_scope_changes_sprint_id_occurred_at_id_idx" ON "sprint_scope_changes"("sprint_id", "occurred_at", "id");

-- AddForeignKey
ALTER TABLE "sprint_scope_changes" ADD CONSTRAINT "sprint_scope_changes_sprint_id_fkey" FOREIGN KEY ("sprint_id") REFERENCES "sprints"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sprint_scope_changes" ADD CONSTRAINT "sprint_scope_changes_organization_id_issue_id_fkey" FOREIGN KEY ("organization_id", "issue_id") REFERENCES "issues"("organization_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sprint_scope_changes" ADD CONSTRAINT "sprint_scope_changes_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE CASCADE;
