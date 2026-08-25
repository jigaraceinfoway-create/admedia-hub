-- CreateEnum
CREATE TYPE "QuoteStatus" AS ENUM ('DRAFT', 'SENT', 'ACCEPTED', 'REJECTED', 'NEGOTIATION_REQUESTED', 'CONVERTED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "CreativeSource" AS ENUM ('ADVERTISER_UPLOAD', 'DESIGN_REQUEST');

-- CreateEnum
CREATE TYPE "CreativeVersionStatus" AS ENUM ('DRAFT', 'UNDER_INTERNAL_REVIEW', 'AWAITING_ADVERTISER', 'REVISION_REQUESTED', 'LOCKED');

-- CreateEnum
CREATE TYPE "ApprovalDecision" AS ENUM ('APPROVED', 'REVISION_REQUESTED', 'REJECTED');

-- CreateEnum
CREATE TYPE "ApprovalType" AS ENUM ('DISCOUNT', 'CREDIT', 'REFUND', 'PRICE_OVERRIDE', 'COMMISSION_CHANGE', 'CANCELLATION');

-- CreateEnum
CREATE TYPE "ApprovalState" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "PaymentMethod" AS ENUM ('UPI', 'CARD', 'NET_BANKING', 'NEFT_RTGS', 'GATEWAY', 'WALLET', 'CREDIT_ACCOUNT');

-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('PENDING', 'CAPTURED', 'FAILED', 'REFUNDED');

-- CreateEnum
CREATE TYPE "ReleaseOrderStatus" AS ENUM ('GENERATED', 'SENT', 'ACCEPTED', 'REJECTED', 'CHANGE_REQUESTED');

-- CreateEnum
CREATE TYPE "InvoiceStatus" AS ENUM ('DRAFT', 'ISSUED', 'PAID', 'OVERDUE', 'CANCELLED');

-- CreateEnum
CREATE TYPE "RefundStatus" AS ENUM ('PENDING', 'APPROVED', 'PROCESSED', 'REJECTED');

-- CreateEnum
CREATE TYPE "CommissionModel" AS ENUM ('PERCENTAGE', 'FIXED', 'MARGIN', 'SLAB');

-- CreateEnum
CREATE TYPE "SettlementStatus" AS ENUM ('PENDING', 'PAID');

-- CreateEnum
CREATE TYPE "TaskTeam" AS ENUM ('BOOKING', 'DESIGN', 'MEDIA_COORDINATION', 'FINANCE');

-- CreateEnum
CREATE TYPE "TaskState" AS ENUM ('OPEN', 'IN_PROGRESS', 'DONE', 'CANCELLED');

-- CreateEnum
CREATE TYPE "NotificationChannel" AS ENUM ('EMAIL', 'SMS', 'WHATSAPP', 'IN_PORTAL');

-- CreateEnum
CREATE TYPE "DocumentKind" AS ENUM ('BRIEF', 'QUOTE', 'PURCHASE_ORDER', 'CREATIVE', 'RELEASE_ORDER', 'PROOF', 'INVOICE', 'RECEIPT', 'OTHER');

-- CreateTable
CREATE TABLE "refresh_tokens" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "revoked_at" TIMESTAMP(3),
    "replaced_by" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "refresh_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quotes" (
    "id" UUID NOT NULL,
    "reference" TEXT NOT NULL,
    "advertiser_id" UUID NOT NULL,
    "status" "QuoteStatus" NOT NULL DEFAULT 'DRAFT',
    "valid_until" DATE NOT NULL,
    "base_price" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "premium" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "discount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "creative_fee" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "service_fee" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "tax" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "total_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "breakdown" JSONB,
    "converted_booking_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "quotes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quote_items" (
    "id" UUID NOT NULL,
    "quote_id" UUID NOT NULL,
    "edition_id" UUID NOT NULL,
    "rate_card_id" UUID NOT NULL,
    "width_cm" DECIMAL(10,2) NOT NULL,
    "height_cm" DECIMAL(10,2) NOT NULL,
    "quantity" DECIMAL(14,4) NOT NULL,
    "position" TEXT,
    "base_amount" DECIMAL(14,2) NOT NULL,
    "premium" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "discount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "line_total" DECIMAL(14,2) NOT NULL,

    CONSTRAINT "quote_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "creative_requests" (
    "id" UUID NOT NULL,
    "reference" TEXT NOT NULL,
    "booking_id" UUID NOT NULL,
    "source" "CreativeSource" NOT NULL,
    "brief" JSONB,
    "assigned_to" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "creative_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "creative_versions" (
    "id" UUID NOT NULL,
    "creative_request_id" UUID NOT NULL,
    "version_number" INTEGER NOT NULL,
    "file_url" TEXT NOT NULL,
    "file_name" TEXT NOT NULL,
    "mime_type" TEXT NOT NULL,
    "file_size_bytes" INTEGER NOT NULL,
    "status" "CreativeVersionStatus" NOT NULL DEFAULT 'DRAFT',
    "uploaded_by" UUID NOT NULL,
    "uploaded_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "locked_at" TIMESTAMP(3),

    CONSTRAINT "creative_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "creative_approvals" (
    "id" UUID NOT NULL,
    "creative_version_id" UUID NOT NULL,
    "decision" "ApprovalDecision" NOT NULL,
    "decided_by" UUID NOT NULL,
    "decided_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "comments" TEXT,

    CONSTRAINT "creative_approvals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "approval_thresholds" (
    "id" UUID NOT NULL,
    "type" "ApprovalType" NOT NULL,
    "min_value" DECIMAL(14,4) NOT NULL,
    "max_value" DECIMAL(14,4),
    "approver_role" "UserRole" NOT NULL,
    "label" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "approval_thresholds_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "approval_requests" (
    "id" UUID NOT NULL,
    "type" "ApprovalType" NOT NULL,
    "state" "ApprovalState" NOT NULL DEFAULT 'PENDING',
    "booking_id" UUID,
    "value" DECIMAL(14,4) NOT NULL,
    "required_role" "UserRole" NOT NULL,
    "requested_by" UUID NOT NULL,
    "decided_by" UUID,
    "decided_at" TIMESTAMP(3),
    "remarks" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "approval_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payments" (
    "id" UUID NOT NULL,
    "reference" TEXT NOT NULL,
    "booking_id" UUID NOT NULL,
    "invoice_id" UUID,
    "method" "PaymentMethod" NOT NULL,
    "status" "PaymentStatus" NOT NULL DEFAULT 'PENDING',
    "amount" DECIMAL(14,2) NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "idempotency_key" TEXT NOT NULL,
    "gateway_reference" TEXT,
    "captured_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_events" (
    "id" UUID NOT NULL,
    "payment_id" UUID,
    "gateway" TEXT NOT NULL,
    "event_id" TEXT NOT NULL,
    "event_type" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "received_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payment_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "release_orders" (
    "id" UUID NOT NULL,
    "reference" TEXT NOT NULL,
    "booking_id" UUID NOT NULL,
    "creative_version_id" UUID NOT NULL,
    "status" "ReleaseOrderStatus" NOT NULL DEFAULT 'GENERATED',
    "issued_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sent_at" TIMESTAMP(3),
    "special_instructions" TEXT,

    CONSTRAINT "release_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "media_confirmations" (
    "id" UUID NOT NULL,
    "release_order_id" UUID NOT NULL,
    "confirmation_number" TEXT NOT NULL,
    "confirmed_by" UUID NOT NULL,
    "confirmed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "conditions" TEXT,

    CONSTRAINT "media_confirmations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "publication_schedules" (
    "id" UUID NOT NULL,
    "release_order_id" UUID NOT NULL,
    "scheduled_date" DATE NOT NULL,
    "page_number" TEXT,
    "slot" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "publication_schedules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "publication_proofs" (
    "id" UUID NOT NULL,
    "schedule_id" UUID NOT NULL,
    "file_url" TEXT NOT NULL,
    "file_name" TEXT NOT NULL,
    "mime_type" TEXT NOT NULL,
    "external_reference" TEXT,
    "uploaded_by" UUID NOT NULL,
    "uploaded_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "verified_by" UUID,
    "verified_at" TIMESTAMP(3),

    CONSTRAINT "publication_proofs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invoices" (
    "id" UUID NOT NULL,
    "reference" TEXT NOT NULL,
    "booking_id" UUID NOT NULL,
    "status" "InvoiceStatus" NOT NULL DEFAULT 'DRAFT',
    "issued_at" TIMESTAMP(3),
    "due_at" TIMESTAMP(3),
    "base_amount" DECIMAL(14,2) NOT NULL,
    "gst_amount" DECIMAL(14,2) NOT NULL,
    "total_amount" DECIMAL(14,2) NOT NULL,
    "taxBreakdown" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "invoices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invoice_items" (
    "id" UUID NOT NULL,
    "invoice_id" UUID NOT NULL,
    "booking_item_id" UUID,
    "description" TEXT NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "tax_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,

    CONSTRAINT "invoice_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "refunds" (
    "id" UUID NOT NULL,
    "reference" TEXT NOT NULL,
    "booking_id" UUID NOT NULL,
    "payment_id" UUID,
    "status" "RefundStatus" NOT NULL DEFAULT 'PENDING',
    "gross_amount" DECIMAL(14,2) NOT NULL,
    "media_cancellation_charge" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "creative_charge" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "portal_cancellation_fee" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "net_refund_amount" DECIMAL(14,2) NOT NULL,
    "processed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "refunds_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "credit_notes" (
    "id" UUID NOT NULL,
    "reference" TEXT NOT NULL,
    "invoice_id" UUID NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "reason" TEXT NOT NULL,
    "issued_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "credit_notes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "commission_rules" (
    "id" UUID NOT NULL,
    "media_partner_id" UUID NOT NULL,
    "model" "CommissionModel" NOT NULL,
    "value" DECIMAL(14,4) NOT NULL DEFAULT 0,
    "effective_from" DATE NOT NULL,
    "effective_to" DATE,
    "is_active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "commission_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "commission_slabs" (
    "id" UUID NOT NULL,
    "commission_rule_id" UUID NOT NULL,
    "min_amount" DECIMAL(14,2) NOT NULL,
    "max_amount" DECIMAL(14,2),
    "percentage" DECIMAL(14,4) NOT NULL,

    CONSTRAINT "commission_slabs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "commissions" (
    "id" UUID NOT NULL,
    "booking_id" UUID NOT NULL,
    "commission_rule_id" UUID NOT NULL,
    "model" "CommissionModel" NOT NULL,
    "computed_amount" DECIMAL(14,2) NOT NULL,
    "partner_payable" DECIMAL(14,2) NOT NULL,
    "computed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "settlement_id" UUID,

    CONSTRAINT "commissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "partner_settlements" (
    "id" UUID NOT NULL,
    "reference" TEXT NOT NULL,
    "media_partner_id" UUID NOT NULL,
    "period_start" DATE NOT NULL,
    "period_end" DATE NOT NULL,
    "status" "SettlementStatus" NOT NULL DEFAULT 'PENDING',
    "total_payable" DECIMAL(14,2) NOT NULL,
    "payment_reference" TEXT,
    "paid_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "partner_settlements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sla_targets" (
    "id" UUID NOT NULL,
    "task_type" TEXT NOT NULL,
    "team" "TaskTeam" NOT NULL,
    "target_hours" INTEGER NOT NULL,
    "amber_at_ratio" DECIMAL(4,2) NOT NULL DEFAULT 0.75,
    "is_active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "sla_targets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tasks" (
    "id" UUID NOT NULL,
    "task_type" TEXT NOT NULL,
    "team" "TaskTeam" NOT NULL,
    "state" "TaskState" NOT NULL DEFAULT 'OPEN',
    "booking_id" UUID,
    "assigned_to" UUID,
    "due_at" TIMESTAMP(3) NOT NULL,
    "completed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tasks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "channel" "NotificationChannel" NOT NULL,
    "event_type" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "booking_id" UUID,
    "sent_at" TIMESTAMP(3),
    "read_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "documents" (
    "id" UUID NOT NULL,
    "kind" "DocumentKind" NOT NULL,
    "booking_id" UUID,
    "file_url" TEXT NOT NULL,
    "file_name" TEXT NOT NULL,
    "mime_type" TEXT NOT NULL,
    "file_size_bytes" INTEGER NOT NULL,
    "uploaded_by" UUID NOT NULL,
    "uploaded_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "documents_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "refresh_tokens_token_hash_key" ON "refresh_tokens"("token_hash");

-- CreateIndex
CREATE INDEX "refresh_tokens_user_id_revoked_at_idx" ON "refresh_tokens"("user_id", "revoked_at");

-- CreateIndex
CREATE INDEX "refresh_tokens_expires_at_idx" ON "refresh_tokens"("expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "quotes_reference_key" ON "quotes"("reference");

-- CreateIndex
CREATE INDEX "quotes_advertiser_id_status_idx" ON "quotes"("advertiser_id", "status");

-- CreateIndex
CREATE INDEX "quote_items_quote_id_idx" ON "quote_items"("quote_id");

-- CreateIndex
CREATE INDEX "quote_items_edition_id_idx" ON "quote_items"("edition_id");

-- CreateIndex
CREATE INDEX "quote_items_rate_card_id_idx" ON "quote_items"("rate_card_id");

-- CreateIndex
CREATE UNIQUE INDEX "creative_requests_reference_key" ON "creative_requests"("reference");

-- CreateIndex
CREATE UNIQUE INDEX "creative_requests_booking_id_key" ON "creative_requests"("booking_id");

-- CreateIndex
CREATE INDEX "creative_requests_assigned_to_idx" ON "creative_requests"("assigned_to");

-- CreateIndex
CREATE INDEX "creative_versions_creative_request_id_status_idx" ON "creative_versions"("creative_request_id", "status");

-- CreateIndex
CREATE INDEX "creative_versions_uploaded_by_idx" ON "creative_versions"("uploaded_by");

-- CreateIndex
CREATE UNIQUE INDEX "creative_versions_creative_request_id_version_number_key" ON "creative_versions"("creative_request_id", "version_number");

-- CreateIndex
CREATE INDEX "creative_approvals_creative_version_id_decided_at_idx" ON "creative_approvals"("creative_version_id", "decided_at");

-- CreateIndex
CREATE INDEX "creative_approvals_decided_by_idx" ON "creative_approvals"("decided_by");

-- CreateIndex
CREATE INDEX "approval_thresholds_type_is_active_idx" ON "approval_thresholds"("type", "is_active");

-- CreateIndex
CREATE INDEX "approval_requests_state_required_role_idx" ON "approval_requests"("state", "required_role");

-- CreateIndex
CREATE INDEX "approval_requests_booking_id_idx" ON "approval_requests"("booking_id");

-- CreateIndex
CREATE INDEX "approval_requests_requested_by_idx" ON "approval_requests"("requested_by");

-- CreateIndex
CREATE INDEX "approval_requests_decided_by_idx" ON "approval_requests"("decided_by");

-- CreateIndex
CREATE UNIQUE INDEX "payments_reference_key" ON "payments"("reference");

-- CreateIndex
CREATE UNIQUE INDEX "payments_idempotency_key_key" ON "payments"("idempotency_key");

-- CreateIndex
CREATE INDEX "payments_booking_id_status_idx" ON "payments"("booking_id", "status");

-- CreateIndex
CREATE INDEX "payments_invoice_id_idx" ON "payments"("invoice_id");

-- CreateIndex
CREATE INDEX "payment_events_payment_id_idx" ON "payment_events"("payment_id");

-- CreateIndex
CREATE UNIQUE INDEX "payment_events_gateway_event_id_key" ON "payment_events"("gateway", "event_id");

-- CreateIndex
CREATE UNIQUE INDEX "release_orders_reference_key" ON "release_orders"("reference");

-- CreateIndex
CREATE UNIQUE INDEX "release_orders_booking_id_key" ON "release_orders"("booking_id");

-- CreateIndex
CREATE INDEX "release_orders_status_idx" ON "release_orders"("status");

-- CreateIndex
CREATE INDEX "release_orders_creative_version_id_idx" ON "release_orders"("creative_version_id");

-- CreateIndex
CREATE UNIQUE INDEX "media_confirmations_release_order_id_key" ON "media_confirmations"("release_order_id");

-- CreateIndex
CREATE INDEX "media_confirmations_confirmed_by_idx" ON "media_confirmations"("confirmed_by");

-- CreateIndex
CREATE UNIQUE INDEX "publication_schedules_release_order_id_key" ON "publication_schedules"("release_order_id");

-- CreateIndex
CREATE INDEX "publication_schedules_scheduled_date_idx" ON "publication_schedules"("scheduled_date");

-- CreateIndex
CREATE INDEX "publication_proofs_schedule_id_idx" ON "publication_proofs"("schedule_id");

-- CreateIndex
CREATE INDEX "publication_proofs_uploaded_by_idx" ON "publication_proofs"("uploaded_by");

-- CreateIndex
CREATE INDEX "publication_proofs_verified_by_idx" ON "publication_proofs"("verified_by");

-- CreateIndex
CREATE UNIQUE INDEX "invoices_reference_key" ON "invoices"("reference");

-- CreateIndex
CREATE INDEX "invoices_booking_id_status_idx" ON "invoices"("booking_id", "status");

-- CreateIndex
CREATE INDEX "invoices_status_due_at_idx" ON "invoices"("status", "due_at");

-- CreateIndex
CREATE INDEX "invoice_items_invoice_id_idx" ON "invoice_items"("invoice_id");

-- CreateIndex
CREATE INDEX "invoice_items_booking_item_id_idx" ON "invoice_items"("booking_item_id");

-- CreateIndex
CREATE UNIQUE INDEX "refunds_reference_key" ON "refunds"("reference");

-- CreateIndex
CREATE INDEX "refunds_booking_id_status_idx" ON "refunds"("booking_id", "status");

-- CreateIndex
CREATE INDEX "refunds_payment_id_idx" ON "refunds"("payment_id");

-- CreateIndex
CREATE UNIQUE INDEX "credit_notes_reference_key" ON "credit_notes"("reference");

-- CreateIndex
CREATE INDEX "credit_notes_invoice_id_idx" ON "credit_notes"("invoice_id");

-- CreateIndex
CREATE INDEX "commission_rules_media_partner_id_is_active_effective_from_idx" ON "commission_rules"("media_partner_id", "is_active", "effective_from");

-- CreateIndex
CREATE INDEX "commission_slabs_commission_rule_id_min_amount_idx" ON "commission_slabs"("commission_rule_id", "min_amount");

-- CreateIndex
CREATE UNIQUE INDEX "commissions_booking_id_key" ON "commissions"("booking_id");

-- CreateIndex
CREATE INDEX "commissions_commission_rule_id_idx" ON "commissions"("commission_rule_id");

-- CreateIndex
CREATE INDEX "commissions_settlement_id_idx" ON "commissions"("settlement_id");

-- CreateIndex
CREATE UNIQUE INDEX "partner_settlements_reference_key" ON "partner_settlements"("reference");

-- CreateIndex
CREATE INDEX "partner_settlements_media_partner_id_status_idx" ON "partner_settlements"("media_partner_id", "status");

-- CreateIndex
CREATE INDEX "partner_settlements_period_start_period_end_idx" ON "partner_settlements"("period_start", "period_end");

-- CreateIndex
CREATE UNIQUE INDEX "sla_targets_task_type_key" ON "sla_targets"("task_type");

-- CreateIndex
CREATE INDEX "tasks_state_due_at_idx" ON "tasks"("state", "due_at");

-- CreateIndex
CREATE INDEX "tasks_team_state_idx" ON "tasks"("team", "state");

-- CreateIndex
CREATE INDEX "tasks_booking_id_idx" ON "tasks"("booking_id");

-- CreateIndex
CREATE INDEX "tasks_assigned_to_idx" ON "tasks"("assigned_to");

-- CreateIndex
CREATE INDEX "notifications_user_id_read_at_idx" ON "notifications"("user_id", "read_at");

-- CreateIndex
CREATE INDEX "notifications_sent_at_idx" ON "notifications"("sent_at");

-- CreateIndex
CREATE INDEX "documents_booking_id_kind_idx" ON "documents"("booking_id", "kind");

-- CreateIndex
CREATE INDEX "documents_uploaded_by_idx" ON "documents"("uploaded_by");

-- AddForeignKey
ALTER TABLE "refresh_tokens" ADD CONSTRAINT "refresh_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_advertiser_id_fkey" FOREIGN KEY ("advertiser_id") REFERENCES "advertisers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quote_items" ADD CONSTRAINT "quote_items_quote_id_fkey" FOREIGN KEY ("quote_id") REFERENCES "quotes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quote_items" ADD CONSTRAINT "quote_items_edition_id_fkey" FOREIGN KEY ("edition_id") REFERENCES "publication_editions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quote_items" ADD CONSTRAINT "quote_items_rate_card_id_fkey" FOREIGN KEY ("rate_card_id") REFERENCES "rate_cards"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "creative_requests" ADD CONSTRAINT "creative_requests_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "campaign_bookings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "creative_requests" ADD CONSTRAINT "creative_requests_assigned_to_fkey" FOREIGN KEY ("assigned_to") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "creative_versions" ADD CONSTRAINT "creative_versions_creative_request_id_fkey" FOREIGN KEY ("creative_request_id") REFERENCES "creative_requests"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "creative_versions" ADD CONSTRAINT "creative_versions_uploaded_by_fkey" FOREIGN KEY ("uploaded_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "creative_approvals" ADD CONSTRAINT "creative_approvals_creative_version_id_fkey" FOREIGN KEY ("creative_version_id") REFERENCES "creative_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "creative_approvals" ADD CONSTRAINT "creative_approvals_decided_by_fkey" FOREIGN KEY ("decided_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "approval_requests" ADD CONSTRAINT "approval_requests_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "campaign_bookings"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "approval_requests" ADD CONSTRAINT "approval_requests_requested_by_fkey" FOREIGN KEY ("requested_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "approval_requests" ADD CONSTRAINT "approval_requests_decided_by_fkey" FOREIGN KEY ("decided_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "campaign_bookings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_events" ADD CONSTRAINT "payment_events_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "payments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "release_orders" ADD CONSTRAINT "release_orders_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "campaign_bookings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "release_orders" ADD CONSTRAINT "release_orders_creative_version_id_fkey" FOREIGN KEY ("creative_version_id") REFERENCES "creative_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "media_confirmations" ADD CONSTRAINT "media_confirmations_release_order_id_fkey" FOREIGN KEY ("release_order_id") REFERENCES "release_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "media_confirmations" ADD CONSTRAINT "media_confirmations_confirmed_by_fkey" FOREIGN KEY ("confirmed_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "publication_schedules" ADD CONSTRAINT "publication_schedules_release_order_id_fkey" FOREIGN KEY ("release_order_id") REFERENCES "release_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "publication_proofs" ADD CONSTRAINT "publication_proofs_schedule_id_fkey" FOREIGN KEY ("schedule_id") REFERENCES "publication_schedules"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "publication_proofs" ADD CONSTRAINT "publication_proofs_uploaded_by_fkey" FOREIGN KEY ("uploaded_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "publication_proofs" ADD CONSTRAINT "publication_proofs_verified_by_fkey" FOREIGN KEY ("verified_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "campaign_bookings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice_items" ADD CONSTRAINT "invoice_items_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice_items" ADD CONSTRAINT "invoice_items_booking_item_id_fkey" FOREIGN KEY ("booking_item_id") REFERENCES "booking_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "campaign_bookings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "payments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "credit_notes" ADD CONSTRAINT "credit_notes_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commission_rules" ADD CONSTRAINT "commission_rules_media_partner_id_fkey" FOREIGN KEY ("media_partner_id") REFERENCES "media_partners"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commission_slabs" ADD CONSTRAINT "commission_slabs_commission_rule_id_fkey" FOREIGN KEY ("commission_rule_id") REFERENCES "commission_rules"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commissions" ADD CONSTRAINT "commissions_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "campaign_bookings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commissions" ADD CONSTRAINT "commissions_commission_rule_id_fkey" FOREIGN KEY ("commission_rule_id") REFERENCES "commission_rules"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commissions" ADD CONSTRAINT "commissions_settlement_id_fkey" FOREIGN KEY ("settlement_id") REFERENCES "partner_settlements"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "partner_settlements" ADD CONSTRAINT "partner_settlements_media_partner_id_fkey" FOREIGN KEY ("media_partner_id") REFERENCES "media_partners"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "campaign_bookings"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_assigned_to_fkey" FOREIGN KEY ("assigned_to") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "campaign_bookings"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_uploaded_by_fkey" FOREIGN KEY ("uploaded_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
