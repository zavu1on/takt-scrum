-- AlterTable
ALTER TABLE "issues" ADD COLUMN     "status_changed_at" TIMESTAMPTZ;

-- Older issues take the last status change of their history. Without one, a done issue takes its
-- completion time and any other issue its creation time. `updated_at` moves with every edit, so it
-- is not used. Deleted issues are filled too.
UPDATE "issues" AS "issue" SET "status_changed_at" = COALESCE(
  (
    SELECT "event"."created_at" FROM "activity_events" AS "event"
    WHERE "event"."issue_id" = "issue"."id"
      AND "event"."type" = 'issue_updated'
      AND "event"."payload" ->> 'field' = 'status'
    ORDER BY "event"."created_at" DESC
    LIMIT 1
  ),
  CASE WHEN "issue"."status" = 'done' THEN "issue"."completed_at" END,
  "issue"."created_at"
);

-- There is no default: every write has to come with the time of the aggregate.
ALTER TABLE "issues" ALTER COLUMN "status_changed_at" SET NOT NULL;
