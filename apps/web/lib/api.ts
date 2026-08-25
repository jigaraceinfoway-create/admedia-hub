import 'server-only';
import type { EditionSummary, Page } from '@app/types';
import { getSession } from './session';

export type { EditionSummary };

/**
 * Server-side API base. Inside the compose network the web container reaches
 * the API by service name; `localhost` would resolve to the web container
 * itself (AGENTS.md §6.6).
 */
const API_BASE = process.env.API_INTERNAL_URL ?? 'http://localhost:3001';

export type FetchResult<T> = { ok: true; data: T } | { ok: false; status: number; error: string };

/** Authenticated server-side call. The bearer token never reaches the browser. */
export async function apiFetch<T>(
  path: string,
  init?: RequestInit & { token?: string },
): Promise<FetchResult<T>> {
  const token = init?.token ?? getSession()?.accessToken;
  try {
    const response = await fetch(`${API_BASE}/api/v1${path}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(init?.headers ?? {}),
      },
      cache: 'no-store',
    });
    if (!response.ok) {
      const body = (await response.json().catch(() => ({}))) as { message?: string | string[] };
      const message = Array.isArray(body.message)
        ? body.message.join(', ')
        : (body.message ?? `API responded ${response.status}`);
      return { ok: false, status: response.status, error: message };
    }
    return { ok: true, data: (await response.json()) as T };
  } catch (error) {
    // The API being unreachable is an expected state during local startup.
    return {
      ok: false,
      status: 0,
      error: error instanceof Error ? error.message : 'API unreachable',
    };
  }
}

export async function fetchEditions(): Promise<FetchResult<readonly EditionSummary[]>> {
  const res = await apiFetch<Page<EditionSummary>>('/media/publications');
  return res.ok ? { ok: true, data: res.data.items } : res;
}

export { API_BASE };
