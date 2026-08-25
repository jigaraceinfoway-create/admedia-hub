import type { CampaignBooking, UserRole } from '@prisma/client';
import { canSeeMargin } from '../principal';

/**
 * Advertiser- and partner-facing booking shape.
 *
 * `partnerCost` and `portalMargin` are absent from this type entirely, not
 * merely optional — so no code path can populate them by accident (I-2).
 */
export interface BookingDto {
  readonly id: string;
  readonly reference: string;
  readonly status: string;
  readonly mediaType: string;
  readonly colour: string;
  readonly publicationDate: string;
  readonly basePrice: string;
  readonly premium: string;
  readonly discount: string;
  readonly creativeFee: string;
  readonly serviceFee: string;
  readonly tax: string;
  readonly sellingPrice: string;
}

/** Admin/Owner view. Adds the confidential figures on top of the base shape. */
export interface BookingWithMarginDto extends BookingDto {
  readonly partnerCost: string;
  readonly portalMargin: string;
}

type BookingRow = Pick<
  CampaignBooking,
  | 'id'
  | 'reference'
  | 'status'
  | 'mediaType'
  | 'colour'
  | 'publicationDate'
  | 'basePrice'
  | 'premium'
  | 'discount'
  | 'creativeFee'
  | 'serviceFee'
  | 'tax'
  | 'sellingPrice'
  | 'partnerCost'
  | 'portalMargin'
>;

/**
 * Serialise a booking for the given role.
 *
 * Field-level authorization applied at serialization, which is the last point
 * every response passes through — a Prisma model leaked straight to HTTP is how
 * partner_cost escapes (AGENTS.md §3.6).
 */
export function serializeBooking(
  row: BookingRow,
  role: UserRole,
): BookingDto | BookingWithMarginDto {
  const base: BookingDto = {
    id: row.id,
    reference: row.reference,
    status: row.status,
    mediaType: row.mediaType,
    colour: row.colour,
    publicationDate: row.publicationDate.toISOString().slice(0, 10),
    basePrice: row.basePrice.toFixed(2),
    premium: row.premium.toFixed(2),
    discount: row.discount.toFixed(2),
    creativeFee: row.creativeFee.toFixed(2),
    serviceFee: row.serviceFee.toFixed(2),
    tax: row.tax.toFixed(2),
    sellingPrice: row.sellingPrice.toFixed(2),
  };

  if (!canSeeMargin(role)) return base;

  return {
    ...base,
    partnerCost: row.partnerCost.toFixed(2),
    portalMargin: row.portalMargin.toFixed(2),
  };
}
