/*
  Warnings:

  - A unique constraint covering the columns `[project_id,backlog_rank]` on the table `issues` will be added. If there are existing duplicate values, this will fail.

*/
-- DropIndex
DROP INDEX "issues_project_id_backlog_rank_idx";

-- CreateIndex
CREATE UNIQUE INDEX "issues_project_id_backlog_rank_key" ON "issues"("project_id", "backlog_rank");
