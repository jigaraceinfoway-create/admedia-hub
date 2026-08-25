import { NextResponse } from 'next/server';
import { apiFetch } from '@/lib/api';

export const dynamic = 'force-dynamic';

/**
 * Server-side proxy for the master-data admin API.
 *
 * Exists so the bearer token stays in the httpOnly cookie: a client component
 * calling the API directly would need the token in the browser, and an XSS on
 * any page would then hand an attacker a working session.
 *
 * The first path segment is allowlisted rather than forwarded blindly. The API
 * role-guards every one of these routes anyway, but a proxy that forwards any
 * path a caller invents is a proxy waiting to be pointed somewhere else
 * (AGENTS.md §8 — allowlist, never denylist).
 */
const ADMIN_RESOURCES = new Set([
  'rate-cards',
  'tax-rules',
  'approval-thresholds',
  'cancellation-bands',
  'commission-rules',
  'sla-targets',
  'portal-policies',
  'ad-sizes',
  'page-profiles',
  'ad-types',
  'holidays',
  'changes',
]);

/** Path segments are joined, never interpolated from anything but the URL. */
function resolve(path: string[]): string | null {
  const [resource] = path;
  if (!resource || !ADMIN_RESOURCES.has(resource)) return null;
  return `/admin/${path.map(encodeURIComponent).join('/')}`;
}

async function forward(
  request: Request,
  path: string[],
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
) {
  const target = resolve(path);
  if (!target) {
    return NextResponse.json({ message: 'Unknown admin resource' }, { status: 404 });
  }

  const body = method === 'GET' || method === 'DELETE' ? undefined : await request.text();
  const res = await apiFetch(target, { method, ...(body ? { body } : {}) });
  return res.ok
    ? NextResponse.json(res.data)
    : NextResponse.json({ message: res.error }, { status: res.status || 502 });
}

export async function GET(request: Request, { params }: { params: { path: string[] } }) {
  return forward(request, params.path, 'GET');
}

export async function POST(request: Request, { params }: { params: { path: string[] } }) {
  return forward(request, params.path, 'POST');
}

export async function PUT(request: Request, { params }: { params: { path: string[] } }) {
  return forward(request, params.path, 'PUT');
}

export async function DELETE(request: Request, { params }: { params: { path: string[] } }) {
  return forward(request, params.path, 'DELETE');
}
