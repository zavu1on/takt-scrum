-- CreateEnum
CREATE TYPE "scrum_role" AS ENUM ('product_owner', 'scrum_master', 'developer');

-- AlterTable
ALTER TABLE "project_members" ADD COLUMN     "scrum_role" "scrum_role";
