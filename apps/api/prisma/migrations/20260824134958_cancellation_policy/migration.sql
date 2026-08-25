-- CreateTable
CREATE TABLE "cancellation_bands" (
    "id" UUID NOT NULL,
    "media_partner_id" UUID,
    "min_days_before" INTEGER NOT NULL,
    "max_days_before" INTEGER,
    "percentage" DECIMAL(14,4) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "cancellation_bands_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "portal_policies" (
    "id" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "value" DECIMAL(14,4) NOT NULL,
    "label" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "portal_policies_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "cancellation_bands_media_partner_id_is_active_min_days_befo_idx" ON "cancellation_bands"("media_partner_id", "is_active", "min_days_before");

-- CreateIndex
CREATE UNIQUE INDEX "portal_policies_key_key" ON "portal_policies"("key");

-- AddForeignKey
ALTER TABLE "cancellation_bands" ADD CONSTRAINT "cancellation_bands_media_partner_id_fkey" FOREIGN KEY ("media_partner_id") REFERENCES "media_partners"("id") ON DELETE SET NULL ON UPDATE CASCADE;
