import { apiFetch } from '@/lib/api';
import {
  ApprovalThresholdEditor,
  type ApprovalThreshold,
} from '@/components/approval-threshold-editor';

export const dynamic = 'force-dynamic';

export default async function ApprovalsAdminPage() {
  const res = await apiFetch<ApprovalThreshold[]>('/admin/approval-thresholds');

  return (
    <main>
      <h1 className="mt-4 text-2xl font-bold tracking-tight">Approval matrix</h1>
      <p className="mt-1 max-w-3xl text-sm text-slate-600">
        Which role has to sign off, by value. Tiers must cover every value from zero upward with
        no gaps &mdash; a value that falls in a gap routes to nobody, and the request sits
        unapproved with no error to say why.
      </p>
      <p className="mt-3 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
        The seeded percentages are an SRS §9.2 open item. They are labelled defaults pending
        sign-off, not agreed thresholds.
      </p>
      <p className="mt-3 text-sm text-slate-600">
        A tier change applies to requests raised after it. A request already in flight keeps the
        approver it was raised against, so a change cannot quietly downgrade who signs it off.
      </p>

      {!res.ok ? (
        <p role="alert" className="mt-6 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          {res.error}
        </p>
      ) : (
        <ApprovalThresholdEditor thresholds={res.data} />
      )}
    </main>
  );
}
