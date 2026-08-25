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

-- DropForeignKey
ALTER TABLE "refresh_tokens" DROP CONSTRAINT "refresh_tokens_user_id_fkey";

-- DropForeignKey
ALTER TABLE "quotes" DROP CONSTRAINT "quotes_advertiser_id_fkey";

-- DropForeignKey
ALTER TABLE "quote_items" DROP CONSTRAINT "quote_items_quote_id_fkey";

-- DropForeignKey
ALTER TABLE "quote_items" DROP CONSTRAINT "quote_items_edition_id_fkey";

-- DropForeignKey
ALTER TABLE "quote_items" DROP CONSTRAINT "quote_items_rate_card_id_fkey";

-- DropForeignKey
ALTER TABLE "creative_requests" DROP CONSTRAINT "creative_requests_booking_id_fkey";

-- DropForeignKey
ALTER TABLE "creative_requests" DROP CONSTRAINT "creative_requests_assigned_to_fkey";

-- DropForeignKey
ALTER TABLE "creative_versions" DROP CONSTRAINT "creative_versions_creative_request_id_fkey";

-- DropForeignKey
ALTER TABLE "creative_versions" DROP CONSTRAINT "creative_versions_uploaded_by_fkey";

-- DropForeignKey
ALTER TABLE "creative_approvals" DROP CONSTRAINT "creative_approvals_creative_version_id_fkey";

-- DropForeignKey
ALTER TABLE "creative_approvals" DROP CONSTRAINT "creative_approvals_decided_by_fkey";

-- DropForeignKey
ALTER TABLE "approval_requests" DROP CONSTRAINT "approval_requests_booking_id_fkey";

-- DropForeignKey
ALTER TABLE "approval_requests" DROP CONSTRAINT "approval_requests_requested_by_fkey";

-- DropForeignKey
ALTER TABLE "approval_requests" DROP CONSTRAINT "approval_requests_decided_by_fkey";

-- DropForeignKey
ALTER TABLE "payments" DROP CONSTRAINT "payments_booking_id_fkey";

-- DropForeignKey
ALTER TABLE "payments" DROP CONSTRAINT "payments_invoice_id_fkey";

-- DropForeignKey
ALTER TABLE "payment_events" DROP CONSTRAINT "payment_events_payment_id_fkey";

-- DropForeignKey
ALTER TABLE "release_orders" DROP CONSTRAINT "release_orders_booking_id_fkey";

-- DropForeignKey
ALTER TABLE "release_orders" DROP CONSTRAINT "release_orders_creative_version_id_fkey";

-- DropForeignKey
ALTER TABLE "media_confirmations" DROP CONSTRAINT "media_confirmations_release_order_id_fkey";

-- DropForeignKey
ALTER TABLE "media_confirmations" DROP CONSTRAINT "media_confirmations_confirmed_by_fkey";

-- DropForeignKey
ALTER TABLE "publication_schedules" DROP CONSTRAINT "publication_schedules_release_order_id_fkey";

-- DropForeignKey
ALTER TABLE "publication_proofs" DROP CONSTRAINT "publication_proofs_schedule_id_fkey";

-- DropForeignKey
ALTER TABLE "publication_proofs" DROP CONSTRAINT "publication_proofs_uploaded_by_fkey";

-- DropForeignKey
ALTER TABLE "publication_proofs" DROP CONSTRAINT "publication_proofs_verified_by_fkey";

-- DropForeignKey
ALTER TABLE "invoices" DROP CONSTRAINT "invoices_booking_id_fkey";

-- DropForeignKey
ALTER TABLE "invoice_items" DROP CONSTRAINT "invoice_items_invoice_id_fkey";

-- DropForeignKey
ALTER TABLE "invoice_items" DROP CONSTRAINT "invoice_items_booking_item_id_fkey";

-- DropForeignKey
ALTER TABLE "refunds" DROP CONSTRAINT "refunds_booking_id_fkey";

-- DropForeignKey
ALTER TABLE "refunds" DROP CONSTRAINT "refunds_payment_id_fkey";

-- DropForeignKey
ALTER TABLE "credit_notes" DROP CONSTRAINT "credit_notes_invoice_id_fkey";

-- DropForeignKey
ALTER TABLE "commission_rules" DROP CONSTRAINT "commission_rules_media_partner_id_fkey";

-- DropForeignKey
ALTER TABLE "commission_slabs" DROP CONSTRAINT "commission_slabs_commission_rule_id_fkey";

-- DropForeignKey
ALTER TABLE "commissions" DROP CONSTRAINT "commissions_booking_id_fkey";

-- DropForeignKey
ALTER TABLE "commissions" DROP CONSTRAINT "commissions_commission_rule_id_fkey";

-- DropForeignKey
ALTER TABLE "commissions" DROP CONSTRAINT "commissions_settlement_id_fkey";

-- DropForeignKey
ALTER TABLE "partner_settlements" DROP CONSTRAINT "partner_settlements_media_partner_id_fkey";

-- DropForeignKey
ALTER TABLE "tasks" DROP CONSTRAINT "tasks_booking_id_fkey";

-- DropForeignKey
ALTER TABLE "tasks" DROP CONSTRAINT "tasks_assigned_to_fkey";

-- DropForeignKey
ALTER TABLE "notifications" DROP CONSTRAINT "notifications_user_id_fkey";

-- DropForeignKey
ALTER TABLE "documents" DROP CONSTRAINT "documents_booking_id_fkey";

-- DropForeignKey
ALTER TABLE "documents" DROP CONSTRAINT "documents_uploaded_by_fkey";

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

-- DropTable
DROP TABLE "refresh_tokens";

-- DropTable
DROP TABLE "quotes";

-- DropTable
DROP TABLE "quote_items";

-- DropTable
DROP TABLE "creative_requests";

-- DropTable
DROP TABLE "creative_versions";

-- DropTable
DROP TABLE "creative_approvals";

-- DropTable
DROP TABLE "approval_thresholds";

-- DropTable
DROP TABLE "approval_requests";

-- DropTable
DROP TABLE "payments";

-- DropTable
DROP TABLE "payment_events";

-- DropTable
DROP TABLE "release_orders";

-- DropTable
DROP TABLE "media_confirmations";

-- DropTable
DROP TABLE "publication_schedules";

-- DropTable
DROP TABLE "publication_proofs";

-- DropTable
DROP TABLE "invoices";

-- DropTable
DROP TABLE "invoice_items";

-- DropTable
DROP TABLE "refunds";

-- DropTable
DROP TABLE "credit_notes";

-- DropTable
DROP TABLE "commission_rules";

-- DropTable
DROP TABLE "commission_slabs";

-- DropTable
DROP TABLE "commissions";

-- DropTable
DROP TABLE "partner_settlements";

-- DropTable
DROP TABLE "sla_targets";

-- DropTable
DROP TABLE "tasks";

-- DropTable
DROP TABLE "notifications";

-- DropTable
DROP TABLE "documents";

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

-- DropEnum
DROP TYPE "QuoteStatus";

-- DropEnum
DROP TYPE "CreativeSource";

-- DropEnum
DROP TYPE "CreativeVersionStatus";

-- DropEnum
DROP TYPE "ApprovalDecision";

-- DropEnum
DROP TYPE "ApprovalType";

-- DropEnum
DROP TYPE "ApprovalState";

-- DropEnum
DROP TYPE "PaymentMethod";

-- DropEnum
DROP TYPE "PaymentStatus";

-- DropEnum
DROP TYPE "ReleaseOrderStatus";

-- DropEnum
DROP TYPE "InvoiceStatus";

-- DropEnum
DROP TYPE "RefundStatus";

-- DropEnum
DROP TYPE "CommissionModel";

-- DropEnum
DROP TYPE "SettlementStatus";

-- DropEnum
DROP TYPE "TaskTeam";

-- DropEnum
DROP TYPE "TaskState";

-- DropEnum
DROP TYPE "NotificationChannel";

-- DropEnum
DROP TYPE "DocumentKind";

