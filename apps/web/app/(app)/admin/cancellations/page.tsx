import { apiFetch } from '@/lib/api';
import {
  CancellationEditor,
  type CancellationBand,
  type PartnerOption,
  type PortalPolicy,
} from '@/components/cancellation-editor';

export const dynamic = 'force-dynamic';

interface CommissionRuleRow {
  mediaPartnerId: string;
  partner: string;
}

export default async function CancellationsAdminPage() {
  const [bands, policies, rules] = await Promise.all([
    apiFetch<CancellationBand[]>('/admin/cancellation-bands'),
    apiFetch<PortalPolicy[]>('/admin/portal-policies'),
    // The commission list is the cheapest place that already carries every
    // partner with its name; a partner endpoint of its own would duplicate it.
    apiFetch<CommissionRuleRow[]>('/admin/commission-rules'),
  ]);

  const partners: PartnerOption[] = rules.ok
    ? Array.from(
        new Map(rules.data.map((r) => [r.mediaPartnerId, r.partner])).entries(),
      ).map(([id, partnerName]) => ({ id, partnerName }))
    : [];

  return (
    <main>
      <h1 className="mt-4 text-2xl font-bold tracking-tight">Cancellation policy</h1>
      <p className="mt-1 max-w-3xl text-sm text-slate-600">
        What a cancellation costs, by how much notice was given. The advertiser sees this as a
        quote before they commit, so the bands need to be defensible.
      </p>
      <p className="mt-3 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
        Cancellation charge bands are an SRS §9.2 open item. The seeded percentages are labelled
        defaults pending sign-off.
      </p>

      {!bands.ok || !policies.ok ? (
        <p role="alert" className="mt-6 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          {bands.ok ? policies.ok ? '' : policies.error : bands.error}
        </p>
      ) : (
        <CancellationEditor
          bands={bands.data}
          policies={policies.data}
          partners={partners}
        />
      )}
    </main>
  );
}
