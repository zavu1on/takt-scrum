-- CreateEnum
CREATE TYPE "issue_type" AS ENUM ('epic', 'story', 'task', 'bug');

-- CreateEnum
CREATE TYPE "issue_status" AS ENUM ('backlog', 'todo', 'in_progress', 'review', 'done');

-- CreateEnum
CREATE TYPE "issue_priority" AS ENUM ('urgent', 'high', 'medium', 'low');

-- CreateTable
CREATE TABLE "issues" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "number" INTEGER NOT NULL,
    "type" "issue_type" NOT NULL,
    "title" VARCHAR(255) NOT NULL,
    "status" "issue_status" NOT NULL,
    "priority" "issue_priority" NOT NULL,
    "story_points" INTEGER,
    "reporter_id" UUID NOT NULL,
    "backlog_rank" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "issues_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "issue_counters" (
    "project_id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "last_number" INTEGER NOT NULL,

    CONSTRAINT "issue_counters_pkey" PRIMARY KEY ("project_id")
);

-- CreateIndex
CREATE INDEX "issues_project_id_backlog_rank_idx" ON "issues"("project_id", "backlog_rank");

-- CreateIndex
CREATE UNIQUE INDEX "issues_project_id_number_key" ON "issues"("project_id", "number");

-- CreateIndex
CREATE UNIQUE INDEX "issues_organization_id_id_key" ON "issues"("organization_id", "id");

-- AddForeignKey
ALTER TABLE "issues" ADD CONSTRAINT "issues_organization_id_project_id_fkey" FOREIGN KEY ("organization_id", "project_id") REFERENCES "projects"("organization_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "issues" ADD CONSTRAINT "issues_reporter_id_fkey" FOREIGN KEY ("reporter_id") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "issue_counters" ADD CONSTRAINT "issue_counters_organization_id_project_id_fkey" FOREIGN KEY ("organization_id", "project_id") REFERENCES "projects"("organization_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;
