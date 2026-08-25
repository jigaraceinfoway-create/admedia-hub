import 'server-only';
import { cookies } from 'next/headers';

export const SESSION_COOKIE = 'admedia_session';

export interface Session {
  readonly accessToken: string;
  readonly user: {
    id: string;
    email: string;
    fullName: string;
    role: string;
    organizationId: string;
  };
}

/**
 * Reads the session from an httpOnly cookie.
 *
 * The token is never exposed to client JavaScript — an XSS on any page would
 * otherwise hand an attacker a working bearer token.
 */
export function getSession(): Session | null {
  const raw = cookies().get(SESSION_COOKIE)?.value;
  if (!raw) return null;
  try {
    return JSON.parse(Buffer.from(raw, 'base64').toString('utf8')) as Session;
  } catch {
    // A malformed cookie is treated as "logged out" rather than crashing the page.
    return null;
  }
}

export function encodeSession(session: Session): string {
  return Buffer.from(JSON.stringify(session), 'utf8').toString('base64');
}

const PORTAL_ROLES = ['PORTAL_OWNER', 'PORTAL_ADMIN', 'SALES_EXECUTIVE', 'DESIGNER', 'FINANCE'];

export function isPortalStaff(role: string): boolean {
  return PORTAL_ROLES.includes(role);
}

export function isPartner(role: string): boolean {
  return role === 'PARTNER_OPERATOR';
}

export function canSeeMargin(role: string): boolean {
  return role === 'PORTAL_ADMIN' || role === 'PORTAL_OWNER';
}
