import { apiFetch } from '@/lib/api';
import { getSession, canSeeMargin, isPartner, isPortalStaff } from '@/lib/session';
import { formatINR } from '@/lib/money';

export const dynamic = 'force-dynamic';

interface AdvertiserDashboard {
  byStatus: Record<string, number>;
  totalBookings: number;
  totalSpend: string;
}

interface OwnerDashboard {
  gmv: string;
  outstandingReceivable: string;
  portalRevenue?: string;
  partnerPayable?: string;
  byMedia: { mediaType: string; bookings: number; advertiserRevenue: string; portalRevenue?: string }[];
}

interface PartnerDashboard {
  byStatus: Record<string, number>;
  settlementPending: string;
  invoiceCount: number;
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4">
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
      {hint ? <p className="mt-1 text-xs text-slate-500">{hint}</p> : null}
    </div>
  );
}

export default async function DashboardPage() {
  const session = getSession()!;
  const { role } = session.user;

  const endpoint = isPortalStaff(role)
    ? '/dashboards/owner'
    : isPartner(role)
      ? '/dashboards/partner'
      : '/dashboards/advertiser';

  const res = await apiFetch<AdvertiserDashboard | OwnerDashboard | PartnerDashboard>(endpoint);

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
      <h1 className="text-2xl font-bold tracking-tight">Dashboard</h1>
      <p className="mt-1 text-sm text-slate-600">
        Signed in as {session.user.email} · {role.replace(/_/g, ' ').toLowerCase()}
      </p>

      {!res.ok ? (
        <div role="alert" className="mt-6 rounded-lg border border-amber-300 bg-amber-50 p-4 text-amber-900">
          <h2 className="font-semibold">Dashboard unavailable</h2>
          <p className="mt-1 text-sm">{res.error}</p>
        </div>
      ) : isPortalStaff(role) ? (
        <OwnerView data={res.data as OwnerDashboard} showMargin={canSeeMargin(role)} />
      ) : isPartner(role) ? (
        <PartnerView data={res.data as PartnerDashboard} />
      ) : (
        <AdvertiserView data={res.data as AdvertiserDashboard} />
      )}
    </main>
  );
}

function StatusGrid({ byStatus }: { byStatus: Record<string, number> }) {
  const entries = Object.entries(byStatus);
  if (entries.length === 0) {
    return <p className="mt-4 text-sm text-slate-600">No bookings yet.</p>;
  }
  return (
    <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {entries.map(([status, count]) => (
        <div key={status} className="rounded border border-slate-200 bg-white px-3 py-2">
          <p className="text-xs uppercase tracking-wide text-slate-500">
            {status.replace(/_/g, ' ').toLowerCase()}
          </p>
          <p className="text-lg font-semibold tabular-nums">{count}</p>
        </div>
      ))}
    </div>
  );
}

function AdvertiserView({ data }: { data: AdvertiserDashboard }) {
  return (
    <section className="mt-6">
      <div className="grid gap-4 sm:grid-cols-2">
        <Stat label="Total campaigns" value={String(data.totalBookings)} />
        <Stat label="Total spend" value={formatINR(data.totalSpend)} />
      </div>
      <h2 className="mt-8 text-lg font-semibold">By status</h2>
      <StatusGrid byStatus={data.byStatus} />
    </section>
  );
}

function PartnerView({ data }: { data: PartnerDashboard }) {
  return (
    <section className="mt-6">
      <div className="grid gap-4 sm:grid-cols-2">
        <Stat
          label="Settlement pending"
          value={formatINR(data.settlementPending)}
          hint="Amount owed to you — the portal's own margin is not shown."
        />
        <Stat label="Invoices" value={String(data.invoiceCount)} />
      </div>
      <h2 className="mt-8 text-lg font-semibold">Your orders by status</h2>
      <StatusGrid byStatus={data.byStatus} />
    </section>
  );
}

function OwnerView({ data, showMargin }: { data: OwnerDashboard; showMargin: boolean }) {
  return (
    <section className="mt-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="GMV" value={formatINR(data.gmv)} />
        <Stat label="Outstanding receivable" value={formatINR(data.outstandingReceivable)} />
        {/* Rendered only for Admin/Owner — the API omits these fields entirely
            for everyone else, so there is nothing to hide client-side (I-2). */}
        {showMargin && data.portalRevenue ? (
          <Stat label="Portal revenue" value={formatINR(data.portalRevenue)} />
        ) : null}
        {showMargin && data.partnerPayable ? (
          <Stat label="Partner payable" value={formatINR(data.partnerPayable)} />
        ) : null}
      </div>

      <h2 className="mt-8 text-lg font-semibold">Revenue by medium</h2>
      <div className="mt-3 overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="w-full min-w-[32rem] text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-100 text-xs uppercase tracking-wide text-slate-600">
            <tr>
              <th scope="col" className="px-4 py-3">Medium</th>
              <th scope="col" className="px-4 py-3 text-right">Bookings</th>
              <th scope="col" className="px-4 py-3 text-right">Advertiser revenue</th>
              {showMargin ? <th scope="col" className="px-4 py-3 text-right">Portal revenue</th> : null}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {data.byMedia.map((m) => (
              <tr key={m.mediaType}>
                <th scope="row" className="px-4 py-3 font-medium">{m.mediaType}</th>
                <td className="px-4 py-3 text-right tabular-nums">{m.bookings}</td>
                <td className="px-4 py-3 text-right tabular-nums">{formatINR(m.advertiserRevenue)}</td>
                {showMargin ? (
                  <td className="px-4 py-3 text-right tabular-nums">
                    {m.portalRevenue ? formatINR(m.portalRevenue) : '—'}
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
