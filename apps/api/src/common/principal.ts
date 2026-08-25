import type { UserRole } from '@prisma/client';

/**
 * The authenticated caller.
 *
 * `organizationId` is the tenant key. Every partner-scoped query is filtered by
 * it (I-1) — never by a value taken from the request body or a path parameter,
 * which the caller controls.
 */
export interface Principal {
  readonly userId: string;
  readonly organizationId: string;
  readonly role: UserRole;
  readonly email: string;
}

/** Roles permitted to see partner cost and portal margin (I-2, FR-SEC-03). */
export const MARGIN_VISIBLE_ROLES: readonly UserRole[] = ['PORTAL_ADMIN', 'PORTAL_OWNER'];

export function canSeeMargin(role: UserRole): boolean {
  return MARGIN_VISIBLE_ROLES.includes(role);
}

/** Roles that act on behalf of the portal rather than an external organization. */
export const PORTAL_ROLES: readonly UserRole[] = [
  'PORTAL_OWNER',
  'PORTAL_ADMIN',
  'SALES_EXECUTIVE',
  'DESIGNER',
  'FINANCE',
];

export function isPortalStaff(role: UserRole): boolean {
  return PORTAL_ROLES.includes(role);
}
