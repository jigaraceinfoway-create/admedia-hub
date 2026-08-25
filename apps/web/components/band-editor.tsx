'use client';

import { useState } from 'react';
import { findBandProblems, type BandRow } from '@/lib/bands';

export { findBandProblems, type BandRow };

/**
 * Editor for a banded set — approval tiers, cancellation charges, commission
 * slabs. All three are `[min, max)` ranges that must tile their whole range.
 *
 * The validation lives in lib/bands so it can be tested without a DOM.
 */

export function BandEditor({
  rows,
  onChange,
  noun,
  unit,
  valueLabel,
  valueOptions,
  valueUnit,
}: {
  rows: BandRow[];
  onChange: (next: BandRow[]) => void;
  /** "tier", "band", "slab" — used in messages and the add button. */
  noun: string;
  /** What the bounds measure: "%", "days", "₹". */
  unit: string;
  valueLabel: string;
  /** Present for a role picker; absent for a free-text percentage. */
  valueOptions?: readonly string[];
  valueUnit?: string;
}) {
  const problems = findBandProblems(rows, noun);
  const problemFor = (index: number) => problems.filter((p) => p.index === index);

  function update(index: number, patch: Partial<BandRow>) {
    onChange(rows.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  }

  function add() {
    // Start the new row where the current highest one ends, which is the only
    // value that keeps the set contiguous.
    const highest = rows.reduce((max, r) => Math.max(max, Number(r.min)), 0);
    onChange([
      ...rows.map((r) => (r.max === null ? { ...r, max: String(highest + 1) } : r)),
      { min: String(highest + 1), max: null, value: valueOptions?.[0] ?? '0', label: '' },
    ]);
  }

  function remove(index: number) {
    onChange(rows.filter((_, i) => i !== index));
  }

  return (
    <div>
      <ul className="space-y-2">
        {rows.map((row, index) => (
          <li key={index} className="rounded border border-slate-200 p-3">
            <div className="flex flex-wrap items-end gap-2">
              <div>
                <label htmlFor={`min-${index}`} className="block text-xs text-slate-500">
                  From ({unit})
                </label>
                <input
                  id={`min-${index}`}
                  type="text"
                  inputMode="decimal"
                  value={row.min}
                  onChange={(e) => update(index, { min: e.target.value })}
                  className="mt-0.5 w-24 rounded border border-slate-300 px-2 py-1 text-sm tabular-nums"
                />
              </div>
              <div>
                <label htmlFor={`max-${index}`} className="block text-xs text-slate-500">
                  Up to ({unit})
                </label>
                <input
                  id={`max-${index}`}
                  type="text"
                  inputMode="decimal"
                  placeholder="no limit"
                  value={row.max ?? ''}
                  onChange={(e) => update(index, { max: e.target.value === '' ? null : e.target.value })}
                  className="mt-0.5 w-24 rounded border border-slate-300 px-2 py-1 text-sm tabular-nums"
                />
              </div>
              <div className="min-w-[12rem]">
                <label htmlFor={`value-${index}`} className="block text-xs text-slate-500">
                  {valueLabel}
                </label>
                {valueOptions ? (
                  <select
                    id={`value-${index}`}
                    value={row.value}
                    onChange={(e) => update(index, { value: e.target.value })}
                    className="mt-0.5 w-full rounded border border-slate-300 px-2 py-1 text-sm"
                  >
                    {valueOptions.map((o) => (
                      <option key={o} value={o}>
                        {o.replace(/_/g, ' ').toLowerCase()}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    id={`value-${index}`}
                    type="text"
                    inputMode="decimal"
                    value={row.value}
                    onChange={(e) => update(index, { value: e.target.value })}
                    className="mt-0.5 w-24 rounded border border-slate-300 px-2 py-1 text-sm tabular-nums"
                  />
                )}
              </div>
              {valueUnit ? <span className="pb-1.5 text-sm text-slate-500">{valueUnit}</span> : null}
              <button
                type="button"
                onClick={() => remove(index)}
                aria-label={`Remove ${noun} ${index + 1}`}
                className="ml-auto pb-1.5 text-xs text-red-700 underline focus:outline-none focus-visible:ring-2 focus-visible:ring-red-400"
              >
                Remove
              </button>
            </div>

            {row.label !== undefined ? (
              <div className="mt-2">
                <label htmlFor={`label-${index}`} className="block text-xs text-slate-500">
                  Label
                </label>
                <input
                  id={`label-${index}`}
                  type="text"
                  value={row.label}
                  onChange={(e) => update(index, { label: e.target.value })}
                  className="mt-0.5 w-full rounded border border-slate-300 px-2 py-1 text-sm"
                />
              </div>
            ) : null}

            {problemFor(index).map((p) => (
              <p key={p.message} role="alert" className="mt-2 text-sm text-red-800">
                {p.message}
              </p>
            ))}
          </li>
        ))}
      </ul>

      <button
        type="button"
        onClick={add}
        className="mt-3 rounded border border-slate-400 px-3 py-1.5 text-sm font-medium hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
      >
        Add a {noun}
      </button>
    </div>
  );
}
