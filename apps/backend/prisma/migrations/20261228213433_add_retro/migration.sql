-- CreateEnum
CREATE TYPE "retro_column" AS ENUM ('went_well', 'went_wrong', 'try_next');

-- CreateTable
CREATE TABLE "retros" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "sprint_id" UUID NOT NULL,

    CONSTRAINT "retros_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "retro_cards" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "retro_id" UUID NOT NULL,
    "column" "retro_column" NOT NULL,
    "text" VARCHAR(500) NOT NULL,
    "author_id" UUID NOT NULL,

    CONSTRAINT "retro_cards_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "retros_sprint_id_key" ON "retros"("sprint_id");

-- CreateIndex
CREATE UNIQUE INDEX "retros_organization_id_id_key" ON "retros"("organization_id", "id");

-- CreateIndex
CREATE INDEX "retro_cards_retro_id_id_idx" ON "retro_cards"("retro_id", "id");

-- AddForeignKey
ALTER TABLE "retros" ADD CONSTRAINT "retros_sprint_id_fkey" FOREIGN KEY ("sprint_id") REFERENCES "sprints"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "retro_cards" ADD CONSTRAINT "retro_cards_organization_id_retro_id_fkey" FOREIGN KEY ("organization_id", "retro_id") REFERENCES "retros"("organization_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "retro_cards" ADD CONSTRAINT "retro_cards_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE CASCADE;
