import type { Prisma } from '@prisma/client';
import type { Principal } from './principal';
import { isPortalStaff } from './principal';

/**
 * Tenant scoping for partner-facing reads (I-1, FR-AUTH-03, NFR-SEC-02).
 *
 * Why a helper and not a global Prisma extension: a partner's ownership of a
 * booking is not a column on the booking. It is reachable only by join —
 *   booking -> items -> edition -> publication -> mediaPartner.organizationId
 * so there is no single field a blanket middleware could filter on. Instead
 * every partner-scoped query composes its `where` from here, and the isolation
 * suite proves it (AGENTS.md §5.3).
 *
 * The organization id always comes from the signed token, never from the
 * request — otherwise a partner could simply ask for someone else's id.
 */
export function bookingsVisibleTo(principal: Principal): Prisma.CampaignBookingWhereInput {
  if (isPortalStaff(principal.role)) {
    // Portal staff legitimately see across partners; margin visibility is a
    // separate concern handled at serialization (I-2).
    return {};
  }

  if (principal.role === 'PARTNER_OPERATOR') {
    // Partners get no raw booking access at all.
    //
    // A multi-publication booking can span two partners (FR-PRT-02). Its
    // sellingPrice and totals therefore cover BOTH partners' inventory, so
    // handing the whole booking to either one leaks what the advertiser spent
    // with a competitor — the exact thing I-2 and US-MPT-03 forbid.
    //
    // The partner's legitimate view is the Release Order: one is issued per
    // (booking, partner), carrying only that partner's line items and their own
    // line total. See releaseOrdersVisibleTo.
    return { id: { in: [] } };
  }

  // Advertiser roles see only their own organization's campaigns.
  return { campaign: { advertiser: { organizationId: principal.organizationId } } };
}

/** Scope for a partner's release orders — the partner portal's primary list. */
export function releaseOrdersVisibleTo(principal: Principal): Prisma.ReleaseOrderWhereInput {
  if (isPortalStaff(principal.role)) return {};
  if (principal.role === 'PARTNER_OPERATOR') {
    // release_orders.media_partner_id IS the tenant key, so this is a direct
    // filter rather than a four-level traversal out through booking items.
    // Fewer moving parts, and the composite index leads with it (§4.3).
    return { mediaPartner: { organizationId: principal.organizationId } };
  }
  // Advertisers do not have a release-order list; deny by construction rather
  // than returning an unscoped query.
  return { id: { in: [] } };
}

/** Scope for invoices. Advertisers see their own; partners see none. */
export function invoicesVisibleTo(principal: Principal): Prisma.InvoiceWhereInput {
  if (isPortalStaff(principal.role)) return {};
  if (principal.role === 'PARTNER_OPERATOR') return { id: { in: [] } };
  return { booking: { campaign: { advertiser: { organizationId: principal.organizationId } } } };
}
