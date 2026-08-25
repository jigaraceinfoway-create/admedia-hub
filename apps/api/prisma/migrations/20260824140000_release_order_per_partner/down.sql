-- Reverse of release_order_per_partner. Collapses back to one RO per booking.
-- Destructive where a booking has more than one RO: only the earliest survives,
-- because the old schema cannot represent the others.
DELETE FROM "release_orders" ro
USING "release_orders" keep
WHERE ro."booking_id" = keep."booking_id"
  AND ro."issued_at" > keep."issued_at";

ALTER TABLE "release_orders" DROP CONSTRAINT IF EXISTS "release_orders_media_partner_id_fkey";
DROP INDEX IF EXISTS "release_orders_media_partner_id_status_idx";
DROP INDEX IF EXISTS "release_orders_booking_id_media_partner_id_key";
CREATE UNIQUE INDEX "release_orders_booking_id_key" ON "release_orders"("booking_id");
ALTER TABLE "release_orders" DROP COLUMN IF EXISTS "media_partner_id";
ALTER TABLE "release_orders" DROP COLUMN IF EXISTS "partner_line_total";
