import { apiFetch } from '@/lib/api';
import { OperationsEditor, type SlaTarget } from '@/components/operations-editor';

export const dynamic = 'force-dynamic';

export default async function OperationsAdminPage() {
  const res = await apiFetch<SlaTarget[]>('/admin/sla-targets');

  return (
    <main>
      <h1 className="mt-4 text-2xl font-bold tracking-tight">SLA targets</h1>
      <p className="mt-1 max-w-3xl text-sm text-slate-600">
        How long each task type has before it breaches, and the point at which it starts warning.
        These drive the task dashboard, not the booking workflow &mdash; a breached SLA is a
        management signal, never a block on the advertiser.
      </p>
      <p className="mt-3 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
        SLA values are an SRS §9.2 open item. The seeded targets are labelled defaults.
      </p>

      {!res.ok ? (
        <p role="alert" className="mt-6 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          {res.error}
        </p>
      ) : (
        <OperationsEditor targets={res.data} />
      )}
    </main>
  );
}
