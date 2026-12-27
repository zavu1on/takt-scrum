-- CreateTable
CREATE TABLE "pulse_snapshots" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "sprint_id" UUID NOT NULL,
    "date" DATE NOT NULL,
    "score" SMALLINT NOT NULL,
    "components" JSONB NOT NULL,
    "reasons" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "pulse_snapshots_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "pulse_snapshots_sprint_id_date_key" ON "pulse_snapshots"("sprint_id", "date");

-- AddForeignKey
ALTER TABLE "pulse_snapshots" ADD CONSTRAINT "pulse_snapshots_sprint_id_fkey" FOREIGN KEY ("sprint_id") REFERENCES "sprints"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CheckConstraint
ALTER TABLE "pulse_snapshots" ADD CONSTRAINT "pulse_snapshots_score_check" CHECK ("score" BETWEEN 0 AND 100);
