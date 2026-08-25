import { apiFetch } from '@/lib/api';

export const dynamic = 'force-dynamic';

interface Task {
  id: string;
  taskType: string;
  team: string;
  state: string;
  slaState: 'GREEN' | 'AMBER' | 'RED';
  hoursRemaining: number;
  bookingReference: string | null;
  assignedTo: string | null;
}

const SLA_STYLE: Record<Task['slaState'], string> = {
  RED: 'bg-red-100 text-red-900',
  AMBER: 'bg-amber-100 text-amber-900',
  GREEN: 'bg-emerald-100 text-emerald-900',
};

export default async function TasksPage() {
  const res = await apiFetch<{ items: Task[]; breached: number }>('/tasks');

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
      <h1 className="text-2xl font-bold tracking-tight">Tasks</h1>
      <p className="mt-1 text-sm text-slate-600">
        Auto-created as bookings move through the lifecycle. Breaches sort to the top.
      </p>

      {!res.ok ? (
        <div role="alert" className="mt-6 rounded-lg border border-amber-300 bg-amber-50 p-4 text-amber-900">
          <p className="text-sm">{res.error}</p>
        </div>
      ) : res.data.items.length === 0 ? (
        <div className="mt-6 rounded-lg border border-slate-300 bg-white p-6 text-center">
          <h2 className="font-semibold">No open tasks</h2>
          <p className="mt-1 text-sm text-slate-600">
            Tasks appear when a booking reaches a status that needs action.
          </p>
        </div>
      ) : (
        <>
          {res.data.breached > 0 ? (
            <p role="status" className="mt-4 rounded bg-red-50 px-3 py-2 text-sm text-red-900">
              {res.data.breached} task{res.data.breached === 1 ? '' : 's'} past SLA.
            </p>
          ) : null}

          <div className="mt-4 overflow-x-auto rounded-lg border border-slate-200 bg-white">
            <table className="w-full min-w-[40rem] text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-100 text-xs uppercase tracking-wide text-slate-600">
                <tr>
                  <th scope="col" className="px-4 py-3">SLA</th>
                  <th scope="col" className="px-4 py-3">Task</th>
                  <th scope="col" className="px-4 py-3">Team</th>
                  <th scope="col" className="px-4 py-3">Booking</th>
                  <th scope="col" className="px-4 py-3 text-right">Hours left</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {res.data.items.map((t) => (
                  <tr key={t.id}>
                    <td className="px-4 py-3">
                      <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${SLA_STYLE[t.slaState]}`}>
                        {t.slaState}
                      </span>
                    </td>
                    <th scope="row" className="px-4 py-3 font-medium">
                      {t.taskType.replace(/_/g, ' ').toLowerCase()}
                    </th>
                    <td className="px-4 py-3">{t.team.replace(/_/g, ' ').toLowerCase()}</td>
                    <td className="px-4 py-3">{t.bookingReference ?? '—'}</td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {t.hoursRemaining < 0 ? `${Math.abs(t.hoursRemaining)}h over` : `${t.hoursRemaining}h`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </main>
  );
}
