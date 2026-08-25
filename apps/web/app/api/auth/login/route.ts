import { NextResponse } from 'next/server';
import { API_BASE } from '@/lib/api';
import { encodeSession, SESSION_COOKIE } from '@/lib/session';

export const dynamic = 'force-dynamic';

/**
 * Login proxy.
 *
 * The browser posts here rather than to the API directly, so the token comes
 * back into an httpOnly cookie instead of being handed to client JavaScript.
 */
export async function POST(request: Request) {
  const body = (await request.json()) as { email?: string; password?: string };

  const upstream = await fetch(`${API_BASE}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: body.email, password: body.password }),
    cache: 'no-store',
  });

  if (!upstream.ok) {
    // Pass the API's deliberately generic message through unchanged.
    const err = (await upstream.json().catch(() => ({}))) as { message?: string };
    return NextResponse.json(
      { message: err.message ?? 'Login failed' },
      { status: upstream.status },
    );
  }

  const data = (await upstream.json()) as {
    accessToken: string;
    user: { id: string; email: string; fullName: string; role: string; organizationId: string };
  };

  const response = NextResponse.json({ ok: true, role: data.user.role });
  response.cookies.set(SESSION_COOKIE, encodeSession(data), {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    // Secure is omitted on plain-HTTP local development; enable behind TLS.
    secure: process.env.NODE_ENV === 'production',
    maxAge: 60 * 60 * 8,
  });
  return response;
}
