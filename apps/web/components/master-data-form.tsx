'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

/**
 * Shared submit plumbing for the master-data screens.
 *
 * Every one of these forms does the same four things — POST or PUT through the
 * server-side proxy, surface the API's message on failure, show what changed on
 * success, and refresh the server component so the table reflects the write.
 * Repeating that per screen is how they drift apart.
 */
export interface SaveState {
  busy: boolean;
  error: string | null;
  notice: string | null;
}

export function useMasterDataSave() {
  const router = useRouter();
  const [state, setState] = useState<SaveState>({ busy: false, error: null, notice: null });

  async function save(
    path: string,
    method: 'POST' | 'PUT' | 'DELETE',
    body: unknown,
    describe: (result: Record<string, unknown>) => string,
  ): Promise<boolean> {
    setState({ busy: true, error: null, notice: null });
    try {
      const res = await fetch(`/api/admin/${path}`, {
        method,
        headers: { 'Content-Type': 'application/json' },
        ...(method === 'DELETE' ? {} : { body: JSON.stringify(body) }),
      });
      const result = await res.json();
      if (!res.ok) {
        setState({ busy: false, error: result.message ?? 'Could not save', notice: null });
        return false;
      }
      setState({ busy: false, error: null, notice: describe(result) });
      router.refresh();
      return true;
    } catch {
      setState({ busy: false, error: 'Could not reach the server.', notice: null });
      return false;
    }
  }

  return { ...state, save };
}

export function Feedback({ error, notice }: { error: string | null; notice: string | null }) {
  if (error) {
    return (
      <p role="alert" className="mt-3 rounded border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-900">
        {error}
      </p>
    );
  }
  if (notice) {
    return (
      <p role="status" className="mt-3 rounded border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
        {notice}
      </p>
    );
  }
  return null;
}

/** A labelled section, so each screen reads as a list of one-topic panels. */
export function Panel({
  title,
  description,
  children,
}: {
  title: string;
  description?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="mt-6 rounded-lg border border-slate-200 bg-white p-4">
      <h2 className="font-semibold">{title}</h2>
      {description ? <p className="mt-1 text-sm text-slate-600">{description}</p> : null}
      {children}
    </section>
  );
}

/** Flags a value the SRS has not signed off, so it reads as provisional. */
export function UnconfirmedNote({ children }: { children: React.ReactNode }) {
  return (
    <p className="mt-3 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
      {children}
    </p>
  );
}

export function SaveButton({
  busy,
  disabled,
  onClick,
  children,
}: {
  busy: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      disabled={busy || disabled}
      onClick={onClick}
      className="mt-4 rounded bg-slate-900 px-4 py-2 font-medium text-white disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 focus-visible:ring-offset-2"
    >
      {busy ? 'Saving…' : children}
    </button>
  );
}
