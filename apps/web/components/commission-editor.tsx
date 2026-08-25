'use client';

import { useState } from 'react';
import { formatINR } from '@/lib/money';
import { BandEditor, findBandProblems, type BandRow } from '@/components/band-editor';
import { Feedback, Panel, SaveButton, useMasterDataSave } from '@/components/master-data-form';

export interface CommissionSlab {
  minAmount: string;
  maxAmount: string | null;
  percentage: string;
}

export interface CommissionRule {
  id: string;
  mediaPartnerId: string;
  partner: string;
  model: string;
  value: string;
  effectiveFrom: string;
  isActive: boolean;
  commissionsUsingThisRule: number;
  slabs: CommissionSlab[];
}

const MODELS = ['PERCENTAGE', 'FIXED', 'MARGIN', 'SLAB'] as const;

const MODEL_HELP: Record<string, string> = {
  PERCENTAGE: 'A percentage of the gross booking value.',
  FIXED: 'A flat amount per booking, in rupees.',
  MARGIN: 'The portal keeps the whole spread between the selling and procurement rate. No rate to set.',
  SLAB: 'Tiered percentages by booking value.',
};

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export function CommissionEditor({ rules }: { rules: CommissionRule[] }) {
  const { busy, error, notice, save } = useMasterDataSave();
  const [open, setOpen] = useState<string | null>(null);
  const [model, setModel] = useState('PERCENTAGE');
  const [value, setValue] = useState('0');
  const [effectiveFrom, setEffectiveFrom] = useState(todayIso());
  const [slabs, setSlabs] = useState<BandRow[]>([]);
  const [remarks, setRemarks] = useState('');

  const active = rules.filter((r) => r.isActive);
  const superseded = rules.filter((r) => !r.isActive);

  function edit(rule: CommissionRule) {
    setOpen(rule.mediaPartnerId);
    setModel(rule.model);
    setValue(String(Number(rule.value)));
    setEffectiveFrom(todayIso());
    setRemarks('');
    setSlabs(
      rule.slabs.map((s) => ({
        min: String(Number(s.minAmount)),
        max: s.maxAmount === null ? null : String(Number(s.maxAmount)),
        value: String(Number(s.percentage)),
      })),
    );
  }

  async function submit(partnerId: string) {
    const ok = await save(
      'commission-rules',
      'POST',
      {
        mediaPartnerId: partnerId,
        model,
        value: model === 'SLAB' || model === 'MARGIN' ? '0' : value,
        effectiveFrom,
        ...(model === 'SLAB'
          ? {
              slabs: slabs.map((s) => ({
                minAmount: s.min,
                maxAmount: s.max,
                percentage: s.value,
              })),
            }
          : {}),
        remarks,
      },
      (result) =>
        `Saved. The previous rule is kept, deactivated, so commissions already computed under it stay explicable.` +
        (result.slabCount ? ` ${result.slabCount} slab(s).` : ''),
    );
    if (ok) setOpen(null);
  }

  const slabProblems = model === 'SLAB' ? findBandProblems(slabs, 'slab') : [];
  const blocked = model === 'SLAB' && (slabs.length === 0 || slabProblems.length > 0);

  return (
    <div>
      <Feedback error={error} notice={notice} />

      {active.map((rule) => (
        <Panel
          key={rule.id}
          title={rule.partner}
          description={
            <>
              {MODEL_HELP[rule.model]} In force since {rule.effectiveFrom}.{' '}
              {rule.commissionsUsingThisRule > 0 ? (
                <>
                  {rule.commissionsUsingThisRule} commission(s) already computed under this rule &mdash;
                  it is superseded, never deleted.
                </>
              ) : null}
            </>
          }
        >
          <p className="mt-2 text-sm">
            <span className="font-medium">{rule.model.toLowerCase()}</span>
            {rule.model === 'FIXED' ? <> &middot; {formatINR(rule.value)} per booking</> : null}
            {rule.model === 'PERCENTAGE' ? <> &middot; {Number(rule.value)}%</> : null}
            {/* MARGIN and SLAB ignore `value`; printing it as "0%" reads as
                "no commission", which is the opposite of what MARGIN means. */}
            {rule.model === 'MARGIN' ? (
              <> &middot; the whole selling-to-procurement spread</>
            ) : null}
          </p>

          {rule.slabs.length > 0 ? (
            <ul className="mt-2 space-y-1 text-sm tabular-nums">
              {rule.slabs.map((s, i) => (
                <li key={i}>
                  {formatINR(s.minAmount)} &ndash;{' '}
                  {s.maxAmount === null ? 'no limit' : formatINR(s.maxAmount)} &rarr;{' '}
                  <strong>{Number(s.percentage)}%</strong>
                </li>
              ))}
            </ul>
          ) : null}

          <button
            type="button"
            onClick={() => (open === rule.mediaPartnerId ? setOpen(null) : edit(rule))}
            aria-expanded={open === rule.mediaPartnerId}
            className="mt-3 rounded border border-slate-300 px-2 py-1 text-xs hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
          >
            {open === rule.mediaPartnerId ? 'Cancel' : 'Change commission'}
          </button>

          {open === rule.mediaPartnerId ? (
            <div className="mt-3 border-t border-slate-200 pt-3">
              <div className="flex flex-wrap items-end gap-3">
                <div>
                  <label htmlFor="model" className="block text-sm font-medium">
                    Model
                  </label>
                  <select
                    id="model"
                    value={model}
                    onChange={(e) => setModel(e.target.value)}
                    className="mt-1 rounded border border-slate-300 px-3 py-2 text-sm"
                  >
                    {MODELS.map((m) => (
                      <option key={m} value={m}>
                        {m.toLowerCase()}
                      </option>
                    ))}
                  </select>
                </div>
                {model === 'SLAB' || model === 'MARGIN' ? null : (
                  <div>
                    <label htmlFor="value" className="block text-sm font-medium">
                      {model === 'FIXED' ? 'Amount (₹)' : 'Percentage'}
                    </label>
                    <input
                      id="value"
                      type="text"
                      inputMode="decimal"
                      value={value}
                      onChange={(e) => setValue(e.target.value)}
                      className="mt-1 w-32 rounded border border-slate-300 px-3 py-2 text-sm tabular-nums"
                    />
                  </div>
                )}
                <div>
                  <label htmlFor="effectiveFrom" className="block text-sm font-medium">
                    Effective from
                  </label>
                  <input
                    id="effectiveFrom"
                    type="date"
                    value={effectiveFrom}
                    onChange={(e) => setEffectiveFrom(e.target.value)}
                    className="mt-1 rounded border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <p className="mt-2 text-sm text-slate-600">{MODEL_HELP[model]}</p>

              {model === 'SLAB' ? (
                <div className="mt-3">
                  <BandEditor
                    rows={slabs}
                    onChange={setSlabs}
                    noun="slab"
                    unit="₹"
                    valueLabel="Commission"
                    valueUnit="%"
                  />
                  {slabs.length === 0 ? (
                    <p className="mt-3 text-sm text-red-800">
                      The slab model needs at least one slab.
                    </p>
                  ) : null}
                </div>
              ) : null}

              <div className="mt-3">
                <label htmlFor="remarks" className="block text-sm font-medium">
                  Reason for the change (recorded in the audit log)
                </label>
                <input
                  id="remarks"
                  type="text"
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <SaveButton
                busy={busy}
                disabled={blocked}
                onClick={() => submit(rule.mediaPartnerId)}
              >
                Save commission
              </SaveButton>
            </div>
          ) : null}
        </Panel>
      ))}

      {superseded.length > 0 ? (
        <Panel
          title="Superseded rules"
          description="Kept because commissions computed under them reference them. A settlement nobody can explain is worse than a stale row."
        >
          <ul className="mt-2 space-y-1 text-sm text-slate-600">
            {superseded.map((r) => (
              <li key={r.id}>
                {r.partner} &middot; {r.model.toLowerCase()} {Number(r.value)} &middot; from{' '}
                {r.effectiveFrom} &middot; {r.commissionsUsingThisRule} commission(s)
              </li>
            ))}
          </ul>
        </Panel>
      ) : null}
    </div>
  );
}
