import Link from 'next/link';
import { apiFetch } from '@/lib/api';
import { getSession, canSeeMargin } from '@/lib/session';
import { formatINR } from '@/lib/money';

export const dynamic = 'force-dynamic';

interface Booking {
  id: string;
  reference: string;
  status: string;
  colour: string;
  publicationDate: string;
  sellingPrice: string;
  partnerCost?: string;
  portalMargin?: string;
}

export default async function BookingsPage() {
  const session = getSession()!;
  const showMargin = canSeeMargin(session.user.role);
  const res = await apiFetch<{ items: Booking[] }>('/bookings');

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
      <h1 className="text-2xl font-bold tracking-tight">Bookings</h1>

      {!res.ok ? (
        <div role="alert" className="mt-6 rounded-lg border border-amber-300 bg-amber-50 p-4 text-amber-900">
          <p className="text-sm">{res.error}</p>
        </div>
      ) : res.data.items.length === 0 ? (
        <div className="mt-6 rounded-lg border border-slate-300 bg-white p-6 text-center">
          <h2 className="font-semibold">No bookings visible</h2>
          <p className="mt-1 text-sm text-slate-600">
            {session.user.role === 'PARTNER_OPERATOR'
              ? 'Media partners work from the Partner orders queue.'
              : 'Create one from “New booking”.'}
          </p>
        </div>
      ) : (
        <div className="mt-6 overflow-x-auto rounded-lg border border-slate-200 bg-white">
          <table className="w-full min-w-[44rem] text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-100 text-xs uppercase tracking-wide text-slate-600">
              <tr>
                <th scope="col" className="px-4 py-3">Reference</th>
                <th scope="col" className="px-4 py-3">Status</th>
                <th scope="col" className="px-4 py-3">Date</th>
                <th scope="col" className="px-4 py-3">Colour</th>
                <th scope="col" className="px-4 py-3 text-right">Selling price</th>
                <th scope="col" className="px-4 py-3">Creative</th>
                {showMargin ? (
                  <>
                    <th scope="col" className="px-4 py-3 text-right">Partner cost</th>
                    <th scope="col" className="px-4 py-3 text-right">Portal margin</th>
                  </>
                ) : null}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {res.data.items.map((b) => (
                <tr key={b.id} className="hover:bg-slate-50">
                  <th scope="row" className="px-4 py-3 font-medium">{b.reference}</th>
                  <td className="px-4 py-3">
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs">
                      {b.status.replace(/_/g, ' ').toLowerCase()}
                    </span>
                  </td>
                  <td className="px-4 py-3 tabular-nums">{b.publicationDate}</td>
                  <td className="px-4 py-3">{b.colour.replace(/_/g, ' ').toLowerCase()}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{formatINR(b.sellingPrice)}</td>
                  <td className="px-4 py-3">
                    <Link
                      href={`/bookings/${b.id}/creative`}
                      className="underline underline-offset-2 hover:text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
                    >
                      Add content
                    </Link>
                  </td>
                  {showMargin ? (
                    <>
                      <td className="px-4 py-3 text-right tabular-nums text-slate-600">
                        {b.partnerCost ? formatINR(b.partnerCost) : '—'}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums font-medium">
                        {b.portalMargin ? formatINR(b.portalMargin) : '—'}
                      </td>
                    </>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {showMargin ? (
        <p className="mt-3 text-xs text-slate-500">
          Partner cost and portal margin are visible to Admin and Portal Owner only.
        </p>
      ) : null}
    </main>
  );
}
