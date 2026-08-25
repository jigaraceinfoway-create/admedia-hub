import { apiFetch } from '@/lib/api';
import { CommissionEditor, type CommissionRule } from '@/components/commission-editor';

export const dynamic = 'force-dynamic';

export default async function CommissionsAdminPage() {
  const res = await apiFetch<CommissionRule[]>('/admin/commission-rules');

  return (
    <main>
      <h1 className="mt-4 text-2xl font-bold tracking-tight">Commissions</h1>
      <p className="mt-1 max-w-3xl text-sm text-slate-600">
        What the portal earns on each partner&rsquo;s bookings. Changing a commission supersedes
        the previous rule rather than editing it, because commissions already computed reference
        the rule that produced them.
      </p>
      <p className="mt-3 text-sm text-slate-600">
        Slab sets must cover every booking value from zero upward with no gaps, or a booking in
        the gap earns no commission at all.
      </p>

      {!res.ok ? (
        <p role="alert" className="mt-6 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          {res.error}
        </p>
      ) : (
        <CommissionEditor rules={res.data} />
      )}
    </main>
  );
}
