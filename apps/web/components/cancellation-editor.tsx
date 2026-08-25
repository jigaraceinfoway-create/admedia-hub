'use client';

import { useState } from 'react';
import { BandEditor, findBandProblems, type BandRow } from '@/components/band-editor';
import { Feedback, Panel, SaveButton, useMasterDataSave } from '@/components/master-data-form';

export interface CancellationBand {
  id: string;
  mediaPartnerId: string | null;
  partner: string | null;
  minDaysBefore: number;
  maxDaysBefore: number | null;
  percentage: string;
}

export interface PortalPolicy {
  id: string;
  key: string;
  value: string;
  label: string;
}

export interface PartnerOption {
  id: string;
  partnerName: string;
}

export function CancellationEditor({
  bands,
  policies,
  partners,
}: {
  bands: CancellationBand[];
  policies: PortalPolicy[];
  partners: PartnerOption[];
}) {
  const { busy, error, notice, save } = useMasterDataSave();

  // `null` is the portal-wide default that partners fall back to when they
  // have no bands of their own.
  const [scope, setScope] = useState<string | null>(null);
  const [rows, setRows] = useState<BandRow[]>(() => toRows(bands, null));
  const [editing, setEditing] = useState(false);
  const [policyEdits, setPolicyEdits] = useState<Record<string, string>>({});

  function toRows(all: CancellationBand[], partnerId: string | null): BandRow[] {
    return all
      .filter((b) => b.mediaPartnerId === partnerId)
      .sort((a, b) => a.minDaysBefore - b.minDaysBefore)
      .map((b) => ({
        min: String(b.minDaysBefore),
        max: b.maxDaysBefore === null ? null : String(b.maxDaysBefore),
        value: String(Number(b.percentage)),
      }));
  }

  function switchScope(partnerId: string | null) {
    setScope(partnerId);
    setRows(toRows(bands, partnerId));
    setEditing(false);
  }

  async function submitBands() {
    const ok = await save(
      'cancellation-bands',
      'PUT',
      {
        ...(scope ? { mediaPartnerId: scope } : {}),
        bands: rows.map((r) => ({
          minDaysBefore: Number(r.min),
          maxDaysBefore: r.max === null ? null : Number(r.max),
          percentage: r.value,
        })),
      },
      (result) =>
        `${result.bandCount} band(s) saved for ${scope ? 'this partner' : 'the portal default'}.`,
    );
    if (ok) setEditing(false);
  }

  async function submitPolicy(policy: PortalPolicy) {
    const value = policyEdits[policy.key] ?? policy.value;
    await save(
      'portal-policies',
      'POST',
      { key: policy.key, value, label: policy.label },
      (result) => `${policy.key} is now ${result.value}.`,
    );
  }

  const problems = findBandProblems(rows, 'band');
  const scopeName = scope ? partners.find((p) => p.id === scope)?.partnerName : null;

  return (
    <div>
      <Feedback error={error} notice={notice} />

      <Panel
        title="Cancellation charge bands"
        description="Counted down from the publication date: cancelling closer to the date costs more. A partner with no bands of its own falls back to the portal default."
      >
        <div className="mt-3">
          <label htmlFor="scope" className="block text-sm font-medium">
            Applies to
          </label>
          <select
            id="scope"
            value={scope ?? ''}
            onChange={(e) => switchScope(e.target.value === '' ? null : e.target.value)}
            className="mt-1 rounded border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="">Portal default (all partners)</option>
            {partners.map((p) => (
              <option key={p.id} value={p.id}>
                {p.partnerName}
              </option>
            ))}
          </select>
        </div>

        {rows.length === 0 && !editing ? (
          <p className="mt-3 text-sm text-slate-600">
            {scopeName} has no bands of its own and uses the portal default.
          </p>
        ) : (
          <ul className="mt-3 space-y-1 text-sm">
            {rows.map((r, i) => (
              <li key={i} className="tabular-nums">
                {r.min}
                {r.max === null ? '+' : `–${r.max}`} days before &rarr;{' '}
                <strong>{r.value}%</strong> charged
              </li>
            ))}
          </ul>
        )}

        <button
          type="button"
          onClick={() => setEditing(!editing)}
          aria-expanded={editing}
          className="mt-3 rounded border border-slate-300 px-2 py-1 text-xs hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
        >
          {editing ? 'Cancel' : rows.length === 0 ? 'Add partner-specific bands' : 'Edit bands'}
        </button>

        {editing ? (
          <div className="mt-3 border-t border-slate-200 pt-3">
            <BandEditor
              rows={rows}
              onChange={setRows}
              noun="band"
              unit="days"
              valueLabel="Charge"
              valueUnit="% of gross"
            />
            {problems.length > 0 ? (
              <p className="mt-3 text-sm text-red-800">
                Fix the {problems.length} problem(s) above before saving.
              </p>
            ) : null}
            <SaveButton busy={busy} disabled={problems.length > 0} onClick={submitBands}>
              Save bands
            </SaveButton>
          </div>
        ) : null}
      </Panel>

      <Panel
        title="Portal policies"
        description="The portal's own charges, applied on top of the media partner's cancellation charge."
      >
        <ul className="mt-3 space-y-3">
          {policies.map((p) => (
            <li key={p.id} className="flex flex-wrap items-end gap-2">
              <div className="min-w-[16rem] flex-1">
                <label htmlFor={`policy-${p.key}`} className="block text-xs text-slate-500">
                  {p.key}
                </label>
                <p className="text-sm text-slate-600">{p.label}</p>
              </div>
              <input
                id={`policy-${p.key}`}
                type="text"
                inputMode="decimal"
                value={policyEdits[p.key] ?? p.value}
                onChange={(e) => setPolicyEdits({ ...policyEdits, [p.key]: e.target.value })}
                className="w-24 rounded border border-slate-300 px-2 py-1 text-sm tabular-nums"
              />
              <button
                type="button"
                disabled={busy}
                onClick={() => submitPolicy(p)}
                className="rounded border border-slate-400 px-3 py-1.5 text-sm hover:bg-slate-50 disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
              >
                Save
              </button>
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}
