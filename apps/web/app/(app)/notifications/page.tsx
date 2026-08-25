import { apiFetch } from '@/lib/api';

export const dynamic = 'force-dynamic';

interface Notification {
  id: string;
  eventType: string;
  subject: string;
  body: string;
  readAt: string | null;
  createdAt: string;
}

export default async function NotificationsPage() {
  const res = await apiFetch<Notification[]>('/notifications');

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">
      <h1 className="text-2xl font-bold tracking-tight">Notifications</h1>

      {!res.ok ? (
        <div role="alert" className="mt-6 rounded-lg border border-amber-300 bg-amber-50 p-4 text-amber-900">
          <p className="text-sm">{res.error}</p>
        </div>
      ) : res.data.length === 0 ? (
        <div className="mt-6 rounded-lg border border-slate-300 bg-white p-6 text-center">
          <h2 className="font-semibold">Nothing yet</h2>
          <p className="mt-1 text-sm text-slate-600">
            Quotes, approvals, payments and invoices all notify you here.
          </p>
        </div>
      ) : (
        <ul className="mt-6 space-y-3">
          {res.data.map((n) => (
            <li
              key={n.id}
              className={`rounded-lg border p-4 ${
                n.readAt ? 'border-slate-200 bg-white' : 'border-slate-900 bg-white'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <p className="font-medium">{n.subject}</p>
                {!n.readAt ? (
                  <span className="rounded-full bg-slate-900 px-2 py-0.5 text-xs text-white">new</span>
                ) : null}
              </div>
              <p className="mt-1 text-sm text-slate-600">{n.body}</p>
              <p className="mt-2 text-xs text-slate-400">
                {n.eventType.replace(/_/g, ' ').toLowerCase()} ·{' '}
                {new Date(n.createdAt).toLocaleString('en-IN')}
              </p>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
