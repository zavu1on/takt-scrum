-- AlterTable
ALTER TABLE "issues" ADD COLUMN     "sprint_id" UUID;

-- CreateIndex
CREATE INDEX "issues_sprint_id_idx" ON "issues"("sprint_id");

-- CreateIndex
CREATE UNIQUE INDEX "sprints_project_id_id_key" ON "sprints"("project_id", "id");

-- AddForeignKey
ALTER TABLE "issues" ADD CONSTRAINT "issues_project_id_sprint_id_fkey" FOREIGN KEY ("project_id", "sprint_id") REFERENCES "sprints"("project_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

