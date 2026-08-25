import { apiFetch } from '@/lib/api';
import {
  PrintCatalogueEditor,
  type AdSize,
  type AdTypeRow,
  type HolidayRow,
  type PageProfileRow,
} from '@/components/print-catalogue-editor';

export const dynamic = 'force-dynamic';

export default async function PrintAdminPage() {
  const [sizes, profiles, adTypes, holidays] = await Promise.all([
    apiFetch<AdSize[]>('/admin/ad-sizes'),
    apiFetch<PageProfileRow[]>('/admin/page-profiles'),
    apiFetch<AdTypeRow[]>('/admin/ad-types'),
    apiFetch<HolidayRow[]>('/admin/holidays'),
  ]);

  const failure = [sizes, profiles, adTypes, holidays].find((r) => !r.ok);

  return (
    <main>
      <h1 className="mt-4 text-2xl font-bold tracking-tight">Print catalogue</h1>
      <p className="mt-1 max-w-3xl text-sm text-slate-600">
        The physical facts of the product: how big a page is, what sizes advertisers can pick, what
        kinds of ad exist, and which dates cannot carry one.
      </p>

      {failure && !failure.ok ? (
        <p role="alert" className="mt-6 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          {failure.error}
        </p>
      ) : sizes.ok && profiles.ok && adTypes.ok && holidays.ok ? (
        <PrintCatalogueEditor
          sizes={sizes.data}
          profiles={profiles.data}
          adTypes={adTypes.data}
          holidays={holidays.data}
        />
      ) : null}
    </main>
  );
}
