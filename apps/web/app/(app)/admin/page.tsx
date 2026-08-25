import Link from 'next/link';
import { apiFetch } from '@/lib/api';

export const dynamic = 'force-dynamic';

interface Change {
  id: string;
  entityType: string;
  action: string;
  performedAt: string;
  performedBy: { fullName: string; role: string } | null;
}

const AREAS = [
  {
    href: '/admin/rates',
    title: 'Rate cards',
    body: 'Base rates, position premiums, colour multipliers. Published as versions so a booking always reprices at the rate that was live when it was made.',
  },
  {
    href: '/admin/tax',
    title: 'Tax rules',
    body: 'GST components applied per line. An SRS §9.2 open item — the seeded rates are labelled defaults.',
  },
  {
    href: '/admin/approvals',
    title: 'Approval matrix',
    body: 'Which role signs off a discount, refund, credit or price override, by value. An SRS §9.2 open item.',
  },
  {
    href: '/admin/cancellations',
    title: 'Cancellation policy',
    body: 'What a cancellation costs by notice period, per partner or portal-wide, plus the portal fee.',
  },
  {
    href: '/admin/commissions',
    title: 'Commissions',
    body: 'Per-partner commission model — percentage, fixed, margin or slab.',
  },
  {
    href: '/admin/operations',
    title: 'SLA targets',
    body: 'How long each task type has before it breaches, and when it turns amber. An SRS §9.2 open item.',
  },
  {
    href: '/admin/print',
    title: 'Print catalogue',
    body: 'Page geometry, ad size presets, ad types, and blocked dates. Page geometry and sizes are an SRS gap — the seeded values are placeholders.',
  },
];

export default async function AdminOverviewPage() {
  const changes = await apiFetch<Change[]>('/admin/changes');

  return (
    <main>
      <h1 className="mt-4 text-2xl font-bold tracking-tight">Master data</h1>
      <p className="mt-1 max-w-3xl text-sm text-slate-600">
        Everything the business configures rather than the code decides &mdash; premiums,
        thresholds, commission rates, SLA targets, page geometry. A value that cannot be changed
        here is a hard-coded constant, which this project treats as a defect.
      </p>

      <ul className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {AREAS.map((a) => (
          <li key={a.href}>
            <Link
              href={a.href}
              className="block h-full rounded-lg border border-slate-200 bg-white p-4 hover:border-slate-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
            >
              <h2 className="font-semibold">{a.title}</h2>
              <p className="mt-1 text-sm text-slate-600">{a.body}</p>
            </Link>
          </li>
        ))}
      </ul>

      <section className="mt-8">
        <h2 className="font-semibold">Recent changes</h2>
        <p className="mt-1 text-sm text-slate-600">
          Every master-data change is recorded with its previous value, in the same transaction as
          the change itself.
        </p>

        {!changes.ok ? (
          <p role="alert" className="mt-3 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            {changes.error}
          </p>
        ) : changes.data.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">Nothing changed yet.</p>
        ) : (
          <ol className="mt-3 divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white text-sm">
            {changes.data.slice(0, 20).map((c) => (
              <li key={c.id} className="flex flex-wrap items-baseline gap-x-3 px-4 py-2">
                <span className="font-medium">{c.action.replace(/_/g, ' ')}</span>
                <span className="text-slate-500">{c.entityType.replace(/_/g, ' ')}</span>
                <span className="ml-auto text-xs text-slate-500">
                  {c.performedBy?.fullName ?? 'system'} ·{' '}
                  {new Date(c.performedAt).toLocaleString('en-IN')}
                </span>
              </li>
            ))}
          </ol>
        )}
      </section>
    </main>
  );
}
