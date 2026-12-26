-- AlterTable
ALTER TABLE "notifications" ADD COLUMN     "day" DATE,
ALTER COLUMN "actor_id" DROP NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "notifications_user_id_type_entity_id_day_key" ON "notifications"("user_id", "type", "entity_id", "day");


-- CheckConstraint: an issue notification has an author and no day, a sprint one the other way round
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_entity_check"
    CHECK (
        ("entity_type" = 'issue' AND "actor_id" IS NOT NULL AND "day" IS NULL)
        OR ("entity_type" = 'sprint' AND "actor_id" IS NULL AND "day" IS NOT NULL)
    );
