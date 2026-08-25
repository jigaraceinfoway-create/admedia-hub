-- Reverse of print_inventory.
ALTER TABLE "page_inventory" DROP CONSTRAINT IF EXISTS "page_inventory_not_oversold";
DROP TABLE IF EXISTS "page_inventory";
DROP TABLE IF EXISTS "page_profiles";
DROP TABLE IF EXISTS "ad_sizes";
ALTER TABLE "publication_editions" DROP COLUMN IF EXISTS "submission_lead_days";
ALTER TABLE "booking_items" DROP COLUMN IF EXISTS "position";
ALTER TABLE "booking_items" DROP COLUMN IF EXISTS "consumed_ccm";
