import { NextResponse } from 'next/server';
import { apiFetch } from '@/lib/api';

export const dynamic = 'force-dynamic';

/**
 * Creative upload proxy.
 *
 * The browser posts the file here; this runs server-side where the httpOnly
 * session cookie is readable, so the bearer token is never exposed to page JS.
 */
export async function POST(request: Request) {
  const body = (await request.json()) as {
    bookingId?: string;
    source?: string;
    fileName?: string;
    mimeType?: string;
    contentBase64?: string;
  };

  if (!body.bookingId) {
    return NextResponse.json({ message: 'bookingId is required' }, { status: 400 });
  }

  // A creative request must exist before versions can hang off it. Creating it
  // here is idempotent from the caller's view: an existing one returns 409,
  // which is a no-op for this flow rather than an error worth surfacing.
  const created = await apiFetch(`/bookings/${body.bookingId}/creative-requests`, {
    method: 'POST',
    body: JSON.stringify({ source: body.source ?? 'ADVERTISER_UPLOAD' }),
  });
  if (!created.ok && created.status !== 409) {
    return NextResponse.json({ message: created.error }, { status: created.status || 502 });
  }

  const res = await apiFetch(`/bookings/${body.bookingId}/creative-versions`, {
    method: 'POST',
    body: JSON.stringify({
      fileName: body.fileName,
      mimeType: body.mimeType,
      contentBase64: body.contentBase64,
    }),
  });

  return res.ok
    ? NextResponse.json(res.data)
    : NextResponse.json({ message: res.error }, { status: res.status || 502 });
}
