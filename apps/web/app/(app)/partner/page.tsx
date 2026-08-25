import { apiFetch } from '@/lib/api';
import { formatINR } from '@/lib/money';

export const dynamic = 'force-dynamic';

interface PartnerOrder {
  id: string;
  reference: string;
  status: string;
  issuedAt: string;
  specialInstructions: string | null;
  /** This partner's own share. The booking's combined total is never sent (I-2). */
  partnerLineTotal: string;
  booking: {
    reference: string;
    publicationDate: string;
    colour: string;
    adType: { label: string };
  };
  items: {
    widthCm: string;
    heightCm: string;
    lineTotal: string;
    edition: { editionName: string; publication: { name: string } };
  }[];
  creativeVersion: { versionNumber: number; fileName: string } | null;
}

export default async function PartnerPage() {
  const res = await apiFetch<PartnerOrder[]>('/partner/orders');

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
      <h1 className="text-2xl font-bold tracking-tight">Partner orders</h1>
      <p className="mt-1 max-w-2xl text-sm text-slate-600">
        Release Orders issued to your organization. One RO is issued per partner, so a
        booking shared with another publication shows only your own line items and your
        own value &mdash; never their share or the combined total.
      </p>

      {!res.ok ? (
        <div role="alert" className="mt-6 rounded-lg border border-amber-300 bg-amber-50 p-4 text-amber-900">
          <p className="text-sm">{res.error}</p>
        </div>
      ) : res.data.length === 0 ? (
        <div className="mt-6 rounded-lg border border-slate-300 bg-white p-6 text-center">
          <h2 className="font-semibold">No orders yet</h2>
          <p className="mt-1 text-sm text-slate-600">
            Release Orders appear here once a booking is approved, paid and its creative is locked.
          </p>
        </div>
      ) : (
        <ul className="mt-6 space-y-4">
          {res.data.map((o) => (
            <li key={o.id} className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-semibold">{o.reference}</p>
                  <p className="text-xs text-slate-500">Booking {o.booking.reference}</p>
                </div>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs">
                  {o.status.replace(/_/g, ' ').toLowerCase()}
                </span>
              </div>

              <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-3">
                <div>
                  <dt className="text-xs uppercase tracking-wide text-slate-500">Publication date</dt>
                  <dd className="tabular-nums">{o.booking.publicationDate?.slice(0, 10)}</dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-wide text-slate-500">Colour</dt>
                  <dd>{o.booking.colour.replace(/_/g, ' ').toLowerCase()}</dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-wide text-slate-500">Your value</dt>
                  <dd className="tabular-nums">{formatINR(o.partnerLineTotal)}</dd>
                </div>
              </dl>

              <ul className="mt-3 space-y-1 text-sm text-slate-700">
                {o.items.map((it, i) => (
                  <li key={i} className="flex justify-between gap-4">
                    <span>
                      {it.edition.publication.name} — {it.edition.editionName} · {it.widthCm}×
                      {it.heightCm} cm
                    </span>
                    <span className="tabular-nums text-slate-600">{formatINR(it.lineTotal)}</span>
                  </li>
                ))}
              </ul>

              {o.creativeVersion ? (
                <p className="mt-3 text-xs text-slate-600">
                  Locked creative: v{o.creativeVersion.versionNumber} · {o.creativeVersion.fileName}
                </p>
              ) : null}
              {o.specialInstructions ? (
                <p className="mt-1 text-xs italic text-slate-600">{o.specialInstructions}</p>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
