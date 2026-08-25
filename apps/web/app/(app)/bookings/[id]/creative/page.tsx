import Link from 'next/link';
import { apiFetch } from '@/lib/api';
import { getSession } from '@/lib/session';
import { CreativeManager, type CreativeVersion } from '@/components/creative-manager';

export const dynamic = 'force-dynamic';

interface Booking {
  id: string;
  reference: string;
  status: string;
  publicationDate: string;
}

interface UploadLimits {
  maxUploadMb: number;
  acceptedMimeTypes: string[];
}

interface VersionsResponse {
  request: { reference: string; source: string };
  versions: CreativeVersion[];
}

const UPLOAD_ROLES = ['ADVERTISER_ADMIN', 'ADVERTISER_USER', 'DESIGNER', 'PORTAL_ADMIN'];
const DECIDE_ROLES = ['ADVERTISER_ADMIN', 'ADVERTISER_USER', 'PORTAL_ADMIN'];

export default async function CreativePage({ params }: { params: { id: string } }) {
  const session = getSession()!;
  const role = session.user.role;

  const [booking, creative, limits] = await Promise.all([
    apiFetch<Booking>(`/bookings/${params.id}`),
    apiFetch<VersionsResponse>(`/bookings/${params.id}/creative-versions`),
    // Served by the API so the cap shown here is the cap actually enforced.
    apiFetch<UploadLimits>('/config/upload'),
  ]);

  if (!booking.ok) {
    return (
      <main className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6">
        <div role="alert" className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-amber-900">
          <h1 className="font-semibold">Booking not available</h1>
          <p className="mt-1 text-sm">{booking.error}</p>
          <Link href="/bookings" className="mt-3 inline-block text-sm underline">
            Back to bookings
          </Link>
        </div>
      </main>
    );
  }

  // A 404 here means no creative request exists yet — an expected starting
  // state, not an error. The upload form creates one on first upload.
  const versions = creative.ok ? creative.data.versions : [];

  return (
    <main className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6">
      <Link href="/bookings" className="text-sm text-slate-600 underline underline-offset-2">
        &larr; Bookings
      </Link>

      <h1 className="mt-2 text-2xl font-bold tracking-tight">
        Creative for {booking.data.reference}
      </h1>
      <p className="mt-1 text-sm text-slate-600">
        Publication date {booking.data.publicationDate} &middot; booking status{' '}
        {booking.data.status.replace(/_/g, ' ').toLowerCase()}
      </p>

      <CreativeManager
        bookingId={params.id}
        versions={versions}
        maxUploadMb={limits.ok ? limits.data.maxUploadMb : 25}
        acceptedMimeTypes={limits.ok ? limits.data.acceptedMimeTypes : []}
        canUpload={UPLOAD_ROLES.includes(role)}
        canDecide={DECIDE_ROLES.includes(role)}
      />
    </main>
  );
}
