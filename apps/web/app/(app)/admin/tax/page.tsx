import Link from 'next/link';
import { apiFetch } from '@/lib/api';
import { TaxRuleEditor, type TaxRule } from '@/components/tax-rule-editor';

export const dynamic = 'force-dynamic';

export default async function TaxAdminPage() {
  const res = await apiFetch<TaxRule[]>('/admin/tax-rules');

  return (
    <main>
      <h1 className="mt-4 text-2xl font-bold tracking-tight">Tax rules</h1>
      <p className="mt-1 max-w-3xl text-sm text-slate-600">
        Applied per line by the pricing engine and itemised on every quote and invoice.{' '}
        <Link href="/admin/rates" className="underline underline-offset-2">
          Rate cards
        </Link>
      </p>

      <div className="mt-4 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
        GST rates are an open item in SRS §9.2. The seeded values are labelled defaults and
        need Finance sign-off before launch.
      </div>

      {!res.ok ? (
        <div role="alert" className="mt-6 rounded-lg border border-amber-300 bg-amber-50 p-4 text-amber-900">
          <p className="text-sm">{res.error}</p>
        </div>
      ) : (
        <TaxRuleEditor rules={res.data} />
      )}
    </main>
  );
}
