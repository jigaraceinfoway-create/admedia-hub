import { NextResponse } from 'next/server';
import { API_BASE } from '@/lib/api';
import { getSession } from '@/lib/session';

export const dynamic = 'force-dynamic';

/**
 * Binary passthrough for the rate-card template.
 *
 * The catch-all admin proxy parses JSON, which would corrupt a workbook, so
 * this route streams the bytes through instead. It is a more specific path than
 * the catch-all, so Next routes here first.
 */
export async function GET() {
  const token = getSession()?.accessToken;
  if (!token) return NextResponse.json({ message: 'Not signed in' }, { status: 401 });

  const upstream = await fetch(`${API_BASE}/api/v1/admin/rate-cards/import/template`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  });

  if (!upstream.ok) {
    const body = (await upstream.json().catch(() => ({}))) as { message?: string };
    return NextResponse.json(
      { message: body.message ?? `API responded ${upstream.status}` },
      { status: upstream.status },
    );
  }

  return new NextResponse(await upstream.arrayBuffer(), {
    headers: {
      'Content-Type':
        upstream.headers.get('content-type') ??
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      // Fixed filename: never reflect anything upstream sent into a header.
      'Content-Disposition': 'attachment; filename="admedia-rate-cards.xlsx"',
    },
  });
}
