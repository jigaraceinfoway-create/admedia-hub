import { NextResponse } from 'next/server';

/** Probed by Dockerfile.web's HEALTHCHECK. Must stay at /api/health. */
export const dynamic = 'force-dynamic';

export function GET() {
  return NextResponse.json({ status: 'ok', uptimeSeconds: Math.floor(process.uptime()) });
}
