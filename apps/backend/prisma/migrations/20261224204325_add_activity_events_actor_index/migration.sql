-- CreateIndex
CREATE INDEX "activity_events_project_id_actor_id_created_at_idx" ON "activity_events"("project_id", "actor_id", "created_at");
