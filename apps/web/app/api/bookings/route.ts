import { NextResponse } from 'next/server';
import { apiFetch } from '@/lib/api';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const body = await request.json();
  const res = await apiFetch('/bookings', { method: 'POST', body: JSON.stringify(body) });
  return res.ok
    ? NextResponse.json(res.data)
    : NextResponse.json({ message: res.error }, { status: res.status || 502 });
}
