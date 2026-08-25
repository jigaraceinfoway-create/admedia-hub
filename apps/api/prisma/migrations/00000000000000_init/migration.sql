-- CreateEnum
CREATE TYPE "OrganizationKind" AS ENUM ('PORTAL', 'ADVERTISER', 'MEDIA_PARTNER');

-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('PORTAL_OWNER', 'PORTAL_ADMIN', 'SALES_EXECUTIVE', 'DESIGNER', 'FINANCE', 'ADVERTISER_ADMIN', 'ADVERTISER_USER', 'PARTNER_OPERATOR');

-- CreateEnum
CREATE TYPE "AdvertiserType" AS ENUM ('INDIVIDUAL', 'COMPANY', 'AGENCY');

-- CreateEnum
CREATE TYPE "CreditTerms" AS ENUM ('PREPAID', 'NET15', 'NET30');

-- CreateEnum
CREATE TYPE "MediaType" AS ENUM ('PRINT', 'DIGITAL', 'TV', 'RADIO');

-- CreateEnum
CREATE TYPE "PartnerStatus" AS ENUM ('ACTIVE', 'SUSPENDED');

-- CreateEnum
CREATE TYPE "AdTypeCode" AS ENUM ('CLASSIFIED_TEXT', 'CLASSIFIED_DISPLAY', 'DISPLAY', 'RECRUITMENT', 'PROPERTY', 'MATRIMONIAL', 'OBITUARY', 'TENDER', 'EDUCATION', 'GOVERNMENT');

-- CreateEnum
CREATE TYPE "RateCardStatus" AS ENUM ('DRAFT', 'ACTIVE', 'EXPIRED');

-- CreateEnum
CREATE TYPE "RuleKind" AS ENUM ('PERCENT', 'MULTIPLIER', 'FIXED');

-- CreateEnum
CREATE TYPE "RuleCategory" AS ENUM ('POSITION', 'COLOUR', 'DATE', 'DISCOUNT', 'SERVICE_FEE');

-- CreateEnum
CREATE TYPE "BookingStatus" AS ENUM ('DRAFT', 'QUOTATION_GENERATED', 'SUBMITTED', 'UNDER_ADMIN_REVIEW', 'CHANGES_REQUIRED', 'CREATIVE_REQUIRED', 'CREATIVE_IN_PROGRESS', 'PROOF_READY', 'AWAITING_ADVERTISER_APPROVAL', 'REVISION_REQUESTED', 'CREATIVE_APPROVED', 'AWAITING_PAYMENT', 'PAYMENT_CONFIRMED', 'RELEASE_ORDER_GENERATED', 'SENT_TO_MEDIA_PARTNER', 'MEDIA_CONFIRMED', 'SCHEDULED', 'PUBLISHED', 'PROOF_RECEIVED', 'COMPLETED', 'SETTLEMENT_PENDING', 'SETTLED', 'CANCELLED', 'REFUND_PENDING', 'REFUNDED');

-- CreateEnum
CREATE TYPE "PrintColour" AS ENUM ('BW', 'TWO_COLOUR', 'FOUR_COLOUR');

-- CreateTable
CREATE TABLE "organizations" (
    "id" UUID NOT NULL,
    "kind" "OrganizationKind" NOT NULL,
    "name" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "organizations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "full_name" TEXT NOT NULL,
    "role" "UserRole" NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "advertisers" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "advertiser_type" "AdvertiserType" NOT NULL,
    "company_name" TEXT NOT NULL,
    "gstin" TEXT,
    "pan" TEXT,
    "billing_address" TEXT,
    "industry" TEXT,
    "credit_terms" "CreditTerms" NOT NULL DEFAULT 'PREPAID',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "advertisers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "media_partners" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "partner_name" TEXT NOT NULL,
    "media_type" "MediaType" NOT NULL,
    "parent_partner_id" UUID,
    "status" "PartnerStatus" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "media_partners_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "publications" (
    "id" UUID NOT NULL,
    "media_partner_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "language" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "publications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "publication_editions" (
    "id" UUID NOT NULL,
    "publication_id" UUID NOT NULL,
    "city_id" UUID NOT NULL,
    "edition_name" TEXT NOT NULL,
    "circulation" INTEGER NOT NULL,
    "submission_cutoff" TEXT NOT NULL DEFAULT '17:00',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "publication_editions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "states" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,

    CONSTRAINT "states_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cities" (
    "id" UUID NOT NULL,
    "state_id" UUID NOT NULL,
    "name" TEXT NOT NULL,

    CONSTRAINT "cities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ad_types" (
    "id" UUID NOT NULL,
    "code" "AdTypeCode" NOT NULL,
    "label" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "ad_types_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "holidays" (
    "id" UUID NOT NULL,
    "date" DATE NOT NULL,
    "name" TEXT NOT NULL,
    "is_blocked" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "holidays_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rate_cards" (
    "id" UUID NOT NULL,
    "edition_id" UUID NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "effective_from" DATE NOT NULL,
    "effective_to" DATE,
    "published_rate" DECIMAL(14,2) NOT NULL,
    "procurement_rate" DECIMAL(14,2) NOT NULL,
    "selling_rate" DECIMAL(14,2) NOT NULL,
    "status" "RateCardStatus" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rate_cards_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rate_rules" (
    "id" UUID NOT NULL,
    "rate_card_id" UUID NOT NULL,
    "category" "RuleCategory" NOT NULL,
    "code" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "kind" "RuleKind" NOT NULL,
    "value" DECIMAL(14,4) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rate_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tax_rules" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "kind" "RuleKind" NOT NULL DEFAULT 'PERCENT',
    "value" DECIMAL(14,4) NOT NULL,
    "effective_from" DATE NOT NULL,
    "effective_to" DATE,
    "is_active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "tax_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "campaigns" (
    "id" UUID NOT NULL,
    "reference" TEXT NOT NULL,
    "advertiser_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "objective" TEXT,
    "start_date" DATE NOT NULL,
    "end_date" DATE NOT NULL,
    "total_value" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "campaigns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "campaign_bookings" (
    "id" UUID NOT NULL,
    "reference" TEXT NOT NULL,
    "campaign_id" UUID NOT NULL,
    "media_type" "MediaType" NOT NULL,
    "ad_type_id" UUID NOT NULL,
    "status" "BookingStatus" NOT NULL DEFAULT 'DRAFT',
    "colour" "PrintColour" NOT NULL DEFAULT 'BW',
    "publication_date" DATE NOT NULL,
    "base_price" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "premium" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "discount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "creative_fee" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "service_fee" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "tax" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "selling_price" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "partner_cost" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "portal_margin" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "campaign_bookings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "booking_items" (
    "id" UUID NOT NULL,
    "booking_id" UUID NOT NULL,
    "edition_id" UUID NOT NULL,
    "rate_card_id" UUID NOT NULL,
    "width_cm" DECIMAL(10,2) NOT NULL,
    "height_cm" DECIMAL(10,2) NOT NULL,
    "quantity" DECIMAL(14,4) NOT NULL,
    "base_amount" DECIMAL(14,2) NOT NULL,
    "premium" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "discount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "line_total" DECIMAL(14,2) NOT NULL,
    "partner_cost" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "booking_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "status_history" (
    "id" UUID NOT NULL,
    "booking_id" UUID NOT NULL,
    "previous_status" "BookingStatus",
    "new_status" "BookingStatus" NOT NULL,
    "changed_by" UUID NOT NULL,
    "changed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "remarks" TEXT,

    CONSTRAINT "status_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" UUID NOT NULL,
    "entity_type" TEXT NOT NULL,
    "entity_id" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "old_value" JSONB,
    "new_value" JSONB,
    "performed_by" UUID NOT NULL,
    "performed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ip_address" TEXT,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "organizations_kind_idx" ON "organizations"("kind");

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE INDEX "users_organization_id_role_idx" ON "users"("organization_id", "role");

-- CreateIndex
CREATE INDEX "advertisers_organization_id_idx" ON "advertisers"("organization_id");

-- CreateIndex
CREATE INDEX "media_partners_organization_id_media_type_idx" ON "media_partners"("organization_id", "media_type");

-- CreateIndex
CREATE INDEX "media_partners_parent_partner_id_idx" ON "media_partners"("parent_partner_id");

-- CreateIndex
CREATE INDEX "publications_media_partner_id_idx" ON "publications"("media_partner_id");

-- CreateIndex
CREATE INDEX "publication_editions_publication_id_idx" ON "publication_editions"("publication_id");

-- CreateIndex
CREATE INDEX "publication_editions_city_id_idx" ON "publication_editions"("city_id");

-- CreateIndex
CREATE UNIQUE INDEX "states_name_key" ON "states"("name");

-- CreateIndex
CREATE UNIQUE INDEX "cities_state_id_name_key" ON "cities"("state_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "ad_types_code_key" ON "ad_types"("code");

-- CreateIndex
CREATE UNIQUE INDEX "holidays_date_name_key" ON "holidays"("date", "name");

-- CreateIndex
CREATE INDEX "rate_cards_edition_id_status_effective_from_idx" ON "rate_cards"("edition_id", "status", "effective_from");

-- CreateIndex
CREATE UNIQUE INDEX "rate_cards_edition_id_version_key" ON "rate_cards"("edition_id", "version");

-- CreateIndex
CREATE INDEX "rate_rules_rate_card_id_category_idx" ON "rate_rules"("rate_card_id", "category");

-- CreateIndex
CREATE UNIQUE INDEX "rate_rules_rate_card_id_code_key" ON "rate_rules"("rate_card_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "tax_rules_code_key" ON "tax_rules"("code");

-- CreateIndex
CREATE INDEX "tax_rules_is_active_effective_from_idx" ON "tax_rules"("is_active", "effective_from");

-- CreateIndex
CREATE UNIQUE INDEX "campaigns_reference_key" ON "campaigns"("reference");

-- CreateIndex
CREATE INDEX "campaigns_advertiser_id_start_date_idx" ON "campaigns"("advertiser_id", "start_date");

-- CreateIndex
CREATE UNIQUE INDEX "campaign_bookings_reference_key" ON "campaign_bookings"("reference");

-- CreateIndex
CREATE INDEX "campaign_bookings_campaign_id_status_idx" ON "campaign_bookings"("campaign_id", "status");

-- CreateIndex
CREATE INDEX "campaign_bookings_status_publication_date_idx" ON "campaign_bookings"("status", "publication_date");

-- CreateIndex
CREATE INDEX "campaign_bookings_ad_type_id_idx" ON "campaign_bookings"("ad_type_id");

-- CreateIndex
CREATE INDEX "booking_items_booking_id_idx" ON "booking_items"("booking_id");

-- CreateIndex
CREATE INDEX "booking_items_edition_id_idx" ON "booking_items"("edition_id");

-- CreateIndex
CREATE INDEX "booking_items_rate_card_id_idx" ON "booking_items"("rate_card_id");

-- CreateIndex
CREATE INDEX "status_history_booking_id_changed_at_idx" ON "status_history"("booking_id", "changed_at");

-- CreateIndex
CREATE INDEX "status_history_changed_by_idx" ON "status_history"("changed_by");

-- CreateIndex
CREATE INDEX "audit_logs_entity_type_entity_id_performed_at_idx" ON "audit_logs"("entity_type", "entity_id", "performed_at");

-- CreateIndex
CREATE INDEX "audit_logs_performed_at_idx" ON "audit_logs"("performed_at");

-- CreateIndex
CREATE INDEX "audit_logs_performed_by_idx" ON "audit_logs"("performed_by");

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "advertisers" ADD CONSTRAINT "advertisers_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "media_partners" ADD CONSTRAINT "media_partners_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "media_partners" ADD CONSTRAINT "media_partners_parent_partner_id_fkey" FOREIGN KEY ("parent_partner_id") REFERENCES "media_partners"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "publications" ADD CONSTRAINT "publications_media_partner_id_fkey" FOREIGN KEY ("media_partner_id") REFERENCES "media_partners"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "publication_editions" ADD CONSTRAINT "publication_editions_publication_id_fkey" FOREIGN KEY ("publication_id") REFERENCES "publications"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "publication_editions" ADD CONSTRAINT "publication_editions_city_id_fkey" FOREIGN KEY ("city_id") REFERENCES "cities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cities" ADD CONSTRAINT "cities_state_id_fkey" FOREIGN KEY ("state_id") REFERENCES "states"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rate_cards" ADD CONSTRAINT "rate_cards_edition_id_fkey" FOREIGN KEY ("edition_id") REFERENCES "publication_editions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rate_rules" ADD CONSTRAINT "rate_rules_rate_card_id_fkey" FOREIGN KEY ("rate_card_id") REFERENCES "rate_cards"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "campaigns" ADD CONSTRAINT "campaigns_advertiser_id_fkey" FOREIGN KEY ("advertiser_id") REFERENCES "advertisers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "campaign_bookings" ADD CONSTRAINT "campaign_bookings_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "campaigns"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "campaign_bookings" ADD CONSTRAINT "campaign_bookings_ad_type_id_fkey" FOREIGN KEY ("ad_type_id") REFERENCES "ad_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "booking_items" ADD CONSTRAINT "booking_items_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "campaign_bookings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "booking_items" ADD CONSTRAINT "booking_items_edition_id_fkey" FOREIGN KEY ("edition_id") REFERENCES "publication_editions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "booking_items" ADD CONSTRAINT "booking_items_rate_card_id_fkey" FOREIGN KEY ("rate_card_id") REFERENCES "rate_cards"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "status_history" ADD CONSTRAINT "status_history_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "campaign_bookings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "status_history" ADD CONSTRAINT "status_history_changed_by_fkey" FOREIGN KEY ("changed_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_performed_by_fkey" FOREIGN KEY ("performed_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

