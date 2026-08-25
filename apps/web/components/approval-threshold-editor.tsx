'use client';

import { useState } from 'react';
import { BandEditor, findBandProblems, type BandRow } from '@/components/band-editor';
import { Feedback, Panel, SaveButton, useMasterDataSave } from '@/components/master-data-form';

export interface ApprovalThreshold {
  id: string;
  type: string;
  minValue: string;
  maxValue: string | null;
  approverRole: string;
  label: string;
}

/** Roles that can hold an approval. Advertiser roles cannot sign off portal money. */
const APPROVER_ROLES = [
  'SALES_EXECUTIVE',
  'PORTAL_ADMIN',
  'FINANCE',
  'PORTAL_OWNER',
] as const;

const TYPES = [
  { type: 'DISCOUNT', unit: '%', description: 'Discount percentage on a booking.' },
  { type: 'REFUND', unit: '₹', description: 'Refund amount on a cancellation.' },
  { type: 'PRICE_OVERRIDE', unit: '₹', description: 'Manual override of the engine price.' },
  { type: 'CREDIT', unit: '₹', description: 'Credit limit granted to an advertiser.' },
  { type: 'CANCELLATION', unit: '₹', description: 'Value of the booking being cancelled.' },
  { type: 'COMMISSION_CHANGE', unit: '%', description: 'Change to a partner commission.' },
] as const;

function toRows(tiers: ApprovalThreshold[]): BandRow[] {
  return tiers.map((t) => ({
    min: String(Number(t.minValue)),
    max: t.maxValue === null ? null : String(Number(t.maxValue)),
    value: t.approverRole,
    label: t.label,
  }));
}

export function ApprovalThresholdEditor({ thresholds }: { thresholds: ApprovalThreshold[] }) {
  const { busy, error, notice, save } = useMasterDataSave();
  const [open, setOpen] = useState<string | null>(null);
  const [rows, setRows] = useState<BandRow[]>([]);

  function edit(type: string) {
    setOpen(type);
    setRows(toRows(thresholds.filter((t) => t.type === type)));
  }

  async function submit(type: string) {
    const ok = await save(
      'approval-thresholds',
      'PUT',
      {
        type,
        tiers: rows.map((r) => ({
          minValue: r.min,
          maxValue: r.max,
          approverRole: r.value,
          label: r.label || `${r.min}+`,
        })),
      },
      (result) => `${type} now has ${result.tierCount} tier(s). The previous set is in the audit log.`,
    );
    if (ok) setOpen(null);
  }

  const problems = findBandProblems(rows, 'tier');

  return (
    <div>
      <Feedback error={error} notice={notice} />

      {TYPES.map(({ type, unit, description }) => {
        const tiers = thresholds.filter((t) => t.type === type);
        return (
          <Panel key={type} title={type.replace(/_/g, ' ').toLowerCase()} description={description}>
            <table className="mt-3 w-full text-left text-sm">
              <caption className="sr-only">{type} approval tiers</caption>
              <thead className="text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th scope="col" className="py-1">Range</th>
                  <th scope="col" className="py-1">Approver</th>
                  <th scope="col" className="py-1">Label</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {tiers.map((t) => (
                  <tr key={t.id}>
                    <td className="py-2 tabular-nums">
                      {unit === '₹' ? '₹' : ''}
                      {Number(t.minValue)}
                      {unit === '%' ? '%' : ''} &ndash;{' '}
                      {t.maxValue === null ? (
                        <span className="text-slate-500">no limit</span>
                      ) : (
                        <>
                          {unit === '₹' ? '₹' : ''}
                          {Number(t.maxValue)}
                          {unit === '%' ? '%' : ''}
                        </>
                      )}
                    </td>
                    <td className="py-2">{t.approverRole.replace(/_/g, ' ').toLowerCase()}</td>
                    <td className="py-2 text-slate-600">{t.label}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <button
              type="button"
              onClick={() => (open === type ? setOpen(null) : edit(type))}
              aria-expanded={open === type}
              className="mt-3 rounded border border-slate-300 px-2 py-1 text-xs hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
            >
              {open === type ? 'Cancel' : 'Edit tiers'}
            </button>

            {open === type ? (
              <div className="mt-3 border-t border-slate-200 pt-3">
                <BandEditor
                  rows={rows}
                  onChange={setRows}
                  noun="tier"
                  unit={unit}
                  valueLabel="Approver role"
                  valueOptions={APPROVER_ROLES}
                />
                {problems.length > 0 ? (
                  <p className="mt-3 text-sm text-red-800">
                    Fix the {problems.length} problem(s) above before saving. A gap means a value
                    in that range routes to nobody.
                  </p>
                ) : null}
                <SaveButton busy={busy} disabled={problems.length > 0} onClick={() => submit(type)}>
                  Save {type.replace(/_/g, ' ').toLowerCase()} tiers
                </SaveButton>
              </div>
            ) : null}
          </Panel>
        );
      })}
    </div>
  );
}
