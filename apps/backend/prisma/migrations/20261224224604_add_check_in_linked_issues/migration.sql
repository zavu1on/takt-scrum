-- AlterTable
ALTER TABLE "check_ins" ADD COLUMN     "linked_issue_ids" UUID[] NOT NULL DEFAULT ARRAY[]::UUID[];
