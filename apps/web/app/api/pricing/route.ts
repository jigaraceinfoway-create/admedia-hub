import { NextResponse } from 'next/server';
import { apiFetch } from '@/lib/api';

export const dynamic = 'force-dynamic';

/**
 * Pricing proxy for the live wizard.
 *
 * The browser cannot call the API directly — it has no token, by design. This
 * runs server-side where the httpOnly cookie is readable.
 */
export async function POST(request: Request) {
  const body = await request.json();
  const res = await apiFetch('/pricing/calculate', { method: 'POST', body: JSON.stringify(body) });
  return res.ok
    ? NextResponse.json(res.data)
    : NextResponse.json({ message: res.error }, { status: res.status || 502 });
}
