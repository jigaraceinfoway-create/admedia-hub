import { SetMetadata } from '@nestjs/common';
import type { UserRole } from '@prisma/client';

export const ROLES_KEY = 'roles';

/**
 * Restrict an endpoint to specific roles.
 *
 * This is only half of authorization: a role check says "an admin may approve
 * bookings", not "this admin may approve THIS booking". Resource ownership is
 * checked separately in the service (AGENTS.md §4.4, FR-AUTH-02).
 */
export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES_KEY, roles);
