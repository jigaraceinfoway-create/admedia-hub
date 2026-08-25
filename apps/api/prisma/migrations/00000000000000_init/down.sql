-- DropForeignKey
ALTER TABLE "users" DROP CONSTRAINT "users_organization_id_fkey";

-- DropForeignKey
ALTER TABLE "advertisers" DROP CONSTRAINT "advertisers_organization_id_fkey";

-- DropForeignKey
ALTER TABLE "media_partners" DROP CONSTRAINT "media_partners_organization_id_fkey";

-- DropForeignKey
ALTER TABLE "media_partners" DROP CONSTRAINT "media_partners_parent_partner_id_fkey";

-- DropForeignKey
ALTER TABLE "publications" DROP CONSTRAINT "publications_media_partner_id_fkey";

-- DropForeignKey
ALTER TABLE "publication_editions" DROP CONSTRAINT "publication_editions_publication_id_fkey";

-- DropForeignKey
ALTER TABLE "publication_editions" DROP CONSTRAINT "publication_editions_city_id_fkey";

-- DropForeignKey
ALTER TABLE "cities" DROP CONSTRAINT "cities_state_id_fkey";

-- DropForeignKey
ALTER TABLE "rate_cards" DROP CONSTRAINT "rate_cards_edition_id_fkey";

-- DropForeignKey
ALTER TABLE "rate_rules" DROP CONSTRAINT "rate_rules_rate_card_id_fkey";

-- DropForeignKey
ALTER TABLE "campaigns" DROP CONSTRAINT "campaigns_advertiser_id_fkey";

-- DropForeignKey
ALTER TABLE "campaign_bookings" DROP CONSTRAINT "campaign_bookings_campaign_id_fkey";

-- DropForeignKey
ALTER TABLE "campaign_bookings" DROP CONSTRAINT "campaign_bookings_ad_type_id_fkey";

-- DropForeignKey
ALTER TABLE "booking_items" DROP CONSTRAINT "booking_items_booking_id_fkey";

-- DropForeignKey
ALTER TABLE "booking_items" DROP CONSTRAINT "booking_items_edition_id_fkey";

-- DropForeignKey
ALTER TABLE "booking_items" DROP CONSTRAINT "booking_items_rate_card_id_fkey";

-- DropForeignKey
ALTER TABLE "status_history" DROP CONSTRAINT "status_history_booking_id_fkey";

-- DropForeignKey
ALTER TABLE "status_history" DROP CONSTRAINT "status_history_changed_by_fkey";

-- DropForeignKey
ALTER TABLE "audit_logs" DROP CONSTRAINT "audit_logs_performed_by_fkey";

-- DropTable
DROP TABLE "organizations";

-- DropTable
DROP TABLE "users";

-- DropTable
DROP TABLE "advertisers";

-- DropTable
DROP TABLE "media_partners";

-- DropTable
DROP TABLE "publications";

-- DropTable
DROP TABLE "publication_editions";

-- DropTable
DROP TABLE "states";

-- DropTable
DROP TABLE "cities";

-- DropTable
DROP TABLE "ad_types";

-- DropTable
DROP TABLE "holidays";

-- DropTable
DROP TABLE "rate_cards";

-- DropTable
DROP TABLE "rate_rules";

-- DropTable
DROP TABLE "tax_rules";

-- DropTable
DROP TABLE "campaigns";

-- DropTable
DROP TABLE "campaign_bookings";

-- DropTable
DROP TABLE "booking_items";

-- DropTable
DROP TABLE "status_history";

-- DropTable
DROP TABLE "audit_logs";

-- DropEnum
DROP TYPE "OrganizationKind";

-- DropEnum
DROP TYPE "UserRole";

-- DropEnum
DROP TYPE "AdvertiserType";

-- DropEnum
DROP TYPE "CreditTerms";

-- DropEnum
DROP TYPE "MediaType";

-- DropEnum
DROP TYPE "PartnerStatus";

-- DropEnum
DROP TYPE "AdTypeCode";

-- DropEnum
DROP TYPE "RateCardStatus";

-- DropEnum
DROP TYPE "RuleKind";

-- DropEnum
DROP TYPE "RuleCategory";

-- DropEnum
DROP TYPE "BookingStatus";

-- DropEnum
DROP TYPE "PrintColour";

