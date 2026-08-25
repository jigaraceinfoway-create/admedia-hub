import { apiFetch, fetchEditions } from '@/lib/api';
import { BookingWizard } from '@/components/booking-wizard';

export const dynamic = 'force-dynamic';

interface BookingSummary { id: string }

export default async function BookPage() {
  const editions = await fetchEditions();

  // The wizard needs a campaign to attach the booking to. Reuse the caller's
  // most recent one rather than making campaign creation a prerequisite step.
  const bookings = await apiFetch<{ items: BookingSummary[] }>('/bookings');
  const campaignId = await resolveCampaignId();

  if (!editions.ok) {
    return (
      <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
        <div role="alert" className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-amber-900">
          <h1 className="font-semibold">Catalogue unavailable</h1>
          <p className="mt-1 text-sm">{editions.error}</p>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
      <h1 className="text-2xl font-bold tracking-tight">New print booking</h1>
      <p className="mt-1 max-w-2xl text-sm text-slate-600">
        Select one or more editions and see a combined price recalculate as you go.
        No rate-card knowledge required.
      </p>
      <BookingWizard editions={editions.data} campaignId={campaignId} />
      <p className="sr-only">{bookings.ok ? `${bookings.data.items.length} existing bookings` : ''}</p>
    </main>
  );
}

/** Resolve a campaign for the current advertiser via the bookings we can see. */
async function resolveCampaignId(): Promise<string | null> {
  const res = await apiFetch<{ items: { id: string }[] }>('/campaigns');
  if (res.ok && res.data.items.length > 0) return res.data.items[0]!.id;
  return null;
}
