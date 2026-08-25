import { NextResponse } from 'next/server';
import { apiFetch } from '@/lib/api';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const body = (await request.json()) as {
    versionId?: string;
    decision?: string;
    comments?: string;
  };
  const res = await apiFetch(`/creative-versions/${body.versionId}/decisions`, {
    method: 'POST',
    body: JSON.stringify({ decision: body.decision, comments: body.comments }),
  });
  return res.ok
    ? NextResponse.json(res.data)
    : NextResponse.json({ message: res.error }, { status: res.status || 502 });
}
