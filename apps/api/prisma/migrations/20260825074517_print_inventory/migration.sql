-- AlterTable
ALTER TABLE "booking_items" ADD COLUMN     "consumed_ccm" DECIMAL(10,2) NOT NULL DEFAULT 0,
ADD COLUMN     "position" TEXT NOT NULL DEFAULT 'ANY_PAGE';

-- AlterTable
ALTER TABLE "publication_editions" ADD COLUMN     "submission_lead_days" INTEGER NOT NULL DEFAULT 1;

-- CreateTable
CREATE TABLE "ad_sizes" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "width_cm" DECIMAL(10,2) NOT NULL,
    "height_cm" DECIMAL(10,2) NOT NULL,
    "is_full_page" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "ad_sizes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "page_profiles" (
    "id" UUID NOT NULL,
    "edition_id" UUID NOT NULL,
    "columns_per_page" INTEGER NOT NULL,
    "column_width_cm" DECIMAL(10,2) NOT NULL,
    "page_height_cm" DECIMAL(10,2) NOT NULL,

    CONSTRAINT "page_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "page_inventory" (
    "id" UUID NOT NULL,
    "edition_id" UUID NOT NULL,
    "publication_date" DATE NOT NULL,
    "position_code" TEXT NOT NULL,
    "capacity_ccm" DECIMAL(10,2) NOT NULL,
    "booked_ccm" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "page_inventory_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ad_sizes_code_key" ON "ad_sizes"("code");

-- CreateIndex
CREATE INDEX "ad_sizes_is_active_idx" ON "ad_sizes"("is_active");

-- CreateIndex
CREATE UNIQUE INDEX "page_profiles_edition_id_key" ON "page_profiles"("edition_id");

-- CreateIndex
CREATE INDEX "page_inventory_edition_id_publication_date_idx" ON "page_inventory"("edition_id", "publication_date");

-- CreateIndex
CREATE UNIQUE INDEX "page_inventory_edition_id_publication_date_position_code_key" ON "page_inventory"("edition_id", "publication_date", "position_code");

-- AddForeignKey
ALTER TABLE "page_profiles" ADD CONSTRAINT "page_profiles_edition_id_fkey" FOREIGN KEY ("edition_id") REFERENCES "publication_editions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "page_inventory" ADD CONSTRAINT "page_inventory_edition_id_fkey" FOREIGN KEY ("edition_id") REFERENCES "publication_editions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Overselling guard at the database level.
--
-- The service does a compare-and-swap on booked_ccm so the failure surfaces as
-- a clean domain error, but two concurrent transactions can both pass an
-- application-level check. This constraint is what makes overselling actually
-- impossible rather than merely unlikely.
ALTER TABLE "page_inventory"
  ADD CONSTRAINT "page_inventory_not_oversold"
  CHECK ("booked_ccm" >= 0 AND "booked_ccm" <= "capacity_ccm");
