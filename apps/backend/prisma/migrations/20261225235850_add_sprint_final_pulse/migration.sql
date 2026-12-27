-- CreateEnum
CREATE TYPE "pulse_zone" AS ENUM ('steady', 'skip', 'arrhythmia');

-- AlterTable
ALTER TABLE "sprints" ADD COLUMN     "final_pulse_score" SMALLINT,
ADD COLUMN     "final_pulse_zone" "pulse_zone";

-- CheckConstraint
-- Both columns are set together. For two empty columns the check is unknown, so the row passes.
ALTER TABLE "sprints" ADD CONSTRAINT "sprints_final_pulse_check" CHECK (
  ("final_pulse_score" IS NULL) = ("final_pulse_zone" IS NULL)
  AND "final_pulse_score" BETWEEN 0 AND 100
);
