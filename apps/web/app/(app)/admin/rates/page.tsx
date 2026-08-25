import Link from 'next/link';
import { apiFetch } from '@/lib/api';
import { RateCardEditor, type EditionRate } from '@/components/rate-card-editor';
import { RateImport } from '@/components/rate-import';

export const dynamic = 'force-dynamic';

export default async function RatesAdminPage() {
  const res = await apiFetch<EditionRate[]>('/admin/rate-cards');

  return (
    <main>
      <h1 className="mt-4 text-2xl font-bold tracking-tight">Rate cards</h1>
      <p className="mt-1 max-w-3xl text-sm text-slate-600">
        Base rates and premiums per edition. Revisions are published as new versions &mdash;
        nothing is edited in place, so a booking always reprices at the rate that was live
        when it was made.{' '}
        <Link href="/admin/tax" className="underline underline-offset-2">
          Tax rules
        </Link>
      </p>

      {!res.ok ? (
        <div role="alert" className="mt-6 rounded-lg border border-amber-300 bg-amber-50 p-4 text-amber-900">
          <p className="text-sm">{res.error}</p>
        </div>
      ) : res.data.length === 0 ? (
        <div className="mt-6 rounded-lg border border-slate-300 bg-white p-6 text-center">
          <h2 className="font-semibold">No editions configured</h2>
          <p className="mt-1 text-sm text-slate-600">Run <code>make seed</code> to load a catalogue.</p>
        </div>
      ) : (
        <>
          <RateImport />
          <RateCardEditor editions={res.data} />
        </>
      )}

      <p className="mt-6 text-xs text-slate-500">
        Procurement rate and margin are visible to Admin and Portal Owner only.
      </p>
    </main>
  );
}
