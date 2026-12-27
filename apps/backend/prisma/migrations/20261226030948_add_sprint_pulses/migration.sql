-- CreateTable
CREATE TABLE "sprint_pulses" (
    "sprint_id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "day" DATE,
    "score" SMALLINT,
    "components" JSONB,
    "reasons" JSONB,
    "measured_no" BIGINT,
    "measured_at" TIMESTAMPTZ,
    "changed_no" BIGINT NOT NULL DEFAULT 0,

    CONSTRAINT "sprint_pulses_pkey" PRIMARY KEY ("sprint_id")
);

-- AddForeignKey
ALTER TABLE "sprint_pulses" ADD CONSTRAINT "sprint_pulses_sprint_id_fkey" FOREIGN KEY ("sprint_id") REFERENCES "sprints"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CheckConstraint
ALTER TABLE "sprint_pulses" ADD CONSTRAINT "sprint_pulses_score_check" CHECK ("score" BETWEEN 0 AND 100);

-- CheckConstraint: a row has either a whole calculation or none of it
ALTER TABLE "sprint_pulses" ADD CONSTRAINT "sprint_pulses_calculation_check"
    CHECK (num_nulls("day", "score", "components", "reasons", "measured_no", "measured_at") IN (0, 6));

-- CreateSequence: numbers of both calculations and changes
CREATE SEQUENCE "sprint_pulse_numbers";
