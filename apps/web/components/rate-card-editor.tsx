'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { formatINR } from '@/lib/money';
import {
  missingColourCodes,
  RateRuleEditor,
  type RateRule,
} from '@/components/rate-rule-editor';

export interface EditionRate {
  editionId: string;
  publication: string;
  edition: string;
  city: string;
  partner: string;
  current: {
    version: number;
    effectiveFrom: string;
    publishedRate: string;
    procurementRate: string;
    sellingRate: string;
    marginPerUnit: string;
    ruleCount: number;
  } | null;
}

/** Today in ISO, for the default effective date. */
function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export function RateCardEditor({ editions }: { editions: EditionRate[] }) {
  const router = useRouter();
  const [openId, setOpenId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [form, setForm] = useState({
    effectiveFrom: todayIso(),
    publishedRate: '',
    procurementRate: '',
    sellingRate: '',
    remarks: '',
  });
  const [rules, setRules] = useState<RateRule[]>([]);
  const [rulesEdited, setRulesEdited] = useState(false);
  const [loadingRules, setLoadingRules] = useState(false);

  async function openFor(row: EditionRate) {
    setOpenId(row.editionId);
    setError(null);
    setNotice(null);
    setRulesEdited(false);
    // Prefill from the current version so a revision is an edit, not re-entry.
    setForm({
      effectiveFrom: todayIso(),
      publishedRate: row.current?.publishedRate ?? '',
      procurementRate: row.current?.procurementRate ?? '',
      sellingRate: row.current?.sellingRate ?? '',
      remarks: '',
    });

    // Load the current version's rules so they can be edited rather than
    // retyped. If this fails we send no `rules` array at all, and the server
    // carries the existing ones forward — the safe default.
    setLoadingRules(true);
    setRules([]);
    try {
      const res = await fetch(`/api/admin/rate-cards/${row.editionId}/versions`);
      if (res.ok) {
        const versions = (await res.json()) as { rules: RateRule[] }[];
        setRules(versions[0]?.rules ?? []);
      }
    } catch {
      // Leave rules empty and untouched; the carry-forward path handles it.
    } finally {
      setLoadingRules(false);
    }
  }

  async function submit(editionId: string) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/rate-cards', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // Only send `rules` when they were actually edited. Omitting the key
        // tells the server to carry the current rules forward, which is safer
        // than sending a list we might have failed to load.
        body: JSON.stringify({ editionId, ...form, ...(rulesEdited ? { rules } : {}) }),
      });
      const body = await res.json();
      if (!res.ok) {
        setError(body.message ?? 'Could not publish the revision');
        return;
      }
      setNotice(
        `Published v${body.version}, effective ${body.effectiveFrom}. ` +
          `${body.ruleCount} premium rule(s) ${rulesEdited ? 'written' : 'carried forward'}. ` +
          `Existing bookings keep v${body.supersedes}.`,
      );
      setOpenId(null);
      router.refresh();
    } catch {
      setError('Could not reach the server.');
    } finally {
      setBusy(false);
    }
  }

  // Mirrors the server's rule: a version that cannot price every colour is not
  // publishable. Checked here only so the button is disabled rather than the
  // request failing — the server check is the one that actually enforces it.
  const blockedByColours = rulesEdited && missingColourCodes(rules).length > 0;

  const margin = (() => {
    const s = Number(form.sellingRate);
    const p = Number(form.procurementRate);
    return Number.isFinite(s) && Number.isFinite(p) ? s - p : null;
  })();

  return (
    <div className="mt-6">
      {notice ? (
        <p role="status" className="mb-4 rounded border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
          {notice}
        </p>
      ) : null}

      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="w-full min-w-[52rem] text-left text-sm">
          <caption className="sr-only">Rate cards by publication edition</caption>
          <thead className="border-b border-slate-200 bg-slate-100 text-xs uppercase tracking-wide text-slate-600">
            <tr>
              <th scope="col" className="px-4 py-3">Publication</th>
              <th scope="col" className="px-4 py-3">Edition</th>
              <th scope="col" className="px-4 py-3 text-right">v</th>
              <th scope="col" className="px-4 py-3">Effective</th>
              <th scope="col" className="px-4 py-3 text-right">Selling /sq.cm</th>
              <th scope="col" className="px-4 py-3 text-right">Procurement</th>
              <th scope="col" className="px-4 py-3 text-right">Margin</th>
              <th scope="col" className="px-4 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {editions.map((row) => (
              <tr key={row.editionId} className="align-top hover:bg-slate-50">
                <th scope="row" className="px-4 py-3 font-medium">
                  {row.publication}
                  <span className="block text-xs font-normal text-slate-500">{row.partner}</span>
                </th>
                <td className="px-4 py-3">
                  {row.edition}
                  <span className="block text-xs text-slate-500">{row.city}</span>
                </td>
                <td className="px-4 py-3 text-right tabular-nums">{row.current?.version ?? '—'}</td>
                <td className="px-4 py-3 tabular-nums">{row.current?.effectiveFrom ?? '—'}</td>
                <td className="px-4 py-3 text-right tabular-nums">
                  {row.current ? formatINR(row.current.sellingRate) : '—'}
                </td>
                <td className="px-4 py-3 text-right tabular-nums text-slate-600">
                  {row.current ? formatINR(row.current.procurementRate) : '—'}
                </td>
                <td className="px-4 py-3 text-right tabular-nums font-medium">
                  {row.current ? formatINR(row.current.marginPerUnit) : '—'}
                </td>
                <td className="px-4 py-3 text-right">
                  <button
                    type="button"
                    onClick={() => (openId === row.editionId ? setOpenId(null) : openFor(row))}
                    aria-expanded={openId === row.editionId}
                    className="rounded border border-slate-300 px-2 py-1 text-xs hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
                  >
                    {openId === row.editionId ? 'Cancel' : 'Revise'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {openId ? (
        <section
          aria-label="Publish a rate revision"
          className="mt-4 rounded-lg border border-slate-300 bg-white p-4"
        >
          <h2 className="font-semibold">Publish a revision</h2>
          <p className="mt-1 text-sm text-slate-600">
            This creates a new version. The current version is never modified, so bookings
            already made keep the rate they were priced at.
          </p>

          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {(
              [
                ['effectiveFrom', 'Effective from', 'date'],
                ['publishedRate', 'Published rate /sq.cm', 'text'],
                ['procurementRate', 'Procurement rate /sq.cm', 'text'],
                ['sellingRate', 'Selling rate /sq.cm', 'text'],
              ] as const
            ).map(([key, label, type]) => (
              <div key={key}>
                <label htmlFor={key} className="block text-sm font-medium">
                  {label}
                </label>
                <input
                  id={key}
                  type={type}
                  inputMode={type === 'text' ? 'decimal' : undefined}
                  value={form[key]}
                  onChange={(e) => setForm({ ...form, [key]: e.target.value })}
                  className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
                />
              </div>
            ))}
          </div>

          {loadingRules ? (
            <p className="mt-4 text-sm text-slate-500">Loading premium rules…</p>
          ) : (
            <RateRuleEditor
              rules={rules}
              onChange={(next) => {
                setRules(next);
                setRulesEdited(true);
              }}
            />
          )}

          <div className="mt-3">
            <label htmlFor="remarks" className="block text-sm font-medium">
              Reason for the change (recorded in the audit log)
            </label>
            <input
              id="remarks"
              type="text"
              value={form.remarks}
              onChange={(e) => setForm({ ...form, remarks: e.target.value })}
              className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          {rulesEdited ? (
            <p className={`mt-3 text-sm ${blockedByColours ? 'text-red-800' : 'text-slate-600'}`}>
              {blockedByColours
                ? 'Add the missing colour rules above before publishing.'
                : `${rules.length} rule(s) will be written to the new version.`}
            </p>
          ) : (
            <p className="mt-3 text-sm text-slate-500">
              Rules unchanged — the current version&rsquo;s rules carry forward.
            </p>
          )}

          {margin !== null ? (
            <p
              className={`mt-3 text-sm ${margin < 0 ? 'text-red-800' : 'text-slate-600'}`}
              role={margin < 0 ? 'alert' : undefined}
            >
              Margin per sq.cm: {formatINR(margin.toFixed(2))}
              {margin < 0 ? ' — the server will reject a selling rate below cost.' : ''}
            </p>
          ) : null}

          {error ? (
            <p role="alert" className="mt-3 rounded bg-red-50 px-3 py-2 text-sm text-red-800">
              {error}
            </p>
          ) : null}

          <button
            type="button"
            disabled={busy || blockedByColours || !form.sellingRate || !form.procurementRate}
            onClick={() => submit(openId)}
            className="mt-4 rounded bg-slate-900 px-4 py-2 font-medium text-white disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 focus-visible:ring-offset-2"
          >
            {busy ? 'Publishing…' : 'Publish revision'}
          </button>
        </section>
      ) : null}
    </div>
  );
}
