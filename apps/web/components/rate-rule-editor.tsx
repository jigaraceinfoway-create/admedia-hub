'use client';

import { useState } from 'react';
import { PRINT_COLOURS } from '@app/types';

export interface RateRule {
  code: string;
  label: string;
  category: string;
  kind: string;
  value: string;
}

const CATEGORIES = ['POSITION', 'COLOUR', 'DATE', 'DISCOUNT', 'SERVICE_FEE'] as const;
const KINDS = ['PERCENT', 'MULTIPLIER', 'FIXED'] as const;

/** Prefix the server's code pattern expects for each category. */
const CODE_PREFIX: Record<string, string> = {
  POSITION: 'position',
  COLOUR: 'colour',
  DATE: 'date',
  DISCOUNT: 'disc',
  SERVICE_FEE: 'fee',
};

/**
 * Every colour needs a rule. The pricing engine looks colours up by exact code
 * and refuses a booking when one is absent, and the server rejects a revision
 * that omits any of them — so these rows cannot be removed here either.
 * Derived from the shared PRINT_COLOURS list, the same source the server uses.
 */
const REQUIRED_COLOUR_CODES: string[] = PRINT_COLOURS.map((c) => `colour:${c}`);

/** Colour rules absent from `rules`. Empty means the set is publishable. */
export function missingColourCodes(rules: RateRule[]): string[] {
  return REQUIRED_COLOUR_CODES.filter((code) => !rules.some((r) => r.code === code));
}

function describe(kind: string, value: string): string {
  if (kind === 'PERCENT') return `+${value}% of base`;
  if (kind === 'MULTIPLIER') {
    const n = Number(value);
    return Number.isFinite(n) ? `${value}x (adds ${((n - 1) * 100).toFixed(0)}% of base)` : `${value}x`;
  }
  return `flat ${value}`;
}

export function RateRuleEditor({
  rules,
  onChange,
}: {
  rules: RateRule[];
  onChange: (next: RateRule[]) => void;
}) {
  const [draft, setDraft] = useState<RateRule>({
    code: '',
    label: '',
    category: 'POSITION',
    kind: 'PERCENT',
    value: '',
  });
  const [addError, setAddError] = useState<string | null>(null);

  const missingColours = missingColourCodes(rules);
  const duplicateCode = rules
    .map((r) => r.code)
    .find((c, i, all) => all.indexOf(c) !== i);

  function update(index: number, patch: Partial<RateRule>) {
    onChange(rules.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  }

  function remove(index: number) {
    onChange(rules.filter((_, i) => i !== index));
  }

  function add() {
    setAddError(null);
    const suffix = draft.code.trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_');
    if (!suffix) {
      setAddError('Give the rule a code, e.g. FRONT_PAGE.');
      return;
    }
    const code = `${CODE_PREFIX[draft.category]}:${suffix}`;
    if (rules.some((r) => r.code === code)) {
      setAddError(`${code} already exists on this rate card.`);
      return;
    }
    if (!draft.value.trim()) {
      setAddError('Give the rule a value.');
      return;
    }
    onChange([...rules, { ...draft, code, label: draft.label.trim() || suffix }]);
    setDraft({ code: '', label: '', category: draft.category, kind: draft.kind, value: '' });
  }

  const grouped = CATEGORIES.map((category) => ({
    category,
    items: rules
      .map((r, i) => ({ rule: r, index: i }))
      .filter(({ rule }) => rule.category === category),
  })).filter((g) => g.items.length > 0);

  return (
    <div className="mt-4 border-t border-slate-200 pt-4">
      <h3 className="font-medium">Premium rules</h3>
      <p className="mt-1 text-sm text-slate-600">
        These are what the pricing engine applies on top of the base rate. They are copied
        into the new version, so edits here take effect only for bookings made after it is
        published.
      </p>

      {missingColours.length > 0 ? (
        <p role="alert" className="mt-3 rounded border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-900">
          Missing colour rules: {missingColours.join(', ')}. Every colour must be priced, so
          the server will reject this revision until each one has a rule. Add them below.
        </p>
      ) : null}

      {duplicateCode ? (
        <p role="alert" className="mt-3 rounded border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-900">
          Duplicate code {duplicateCode} — the server will reject this.
        </p>
      ) : null}

      <div className="mt-3 space-y-4">
        {grouped.map(({ category, items }) => (
          <fieldset key={category} className="rounded border border-slate-200 p-3">
            <legend className="px-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
              {category.replace(/_/g, ' ').toLowerCase()}
            </legend>
            <ul className="space-y-2">
              {items.map(({ rule, index }) => (
                <li key={rule.code} className="flex flex-wrap items-end gap-2">
                  <div className="min-w-[10rem] flex-1">
                    <label htmlFor={`label-${rule.code}`} className="block text-xs text-slate-500">
                      {rule.code}
                    </label>
                    <input
                      id={`label-${rule.code}`}
                      type="text"
                      value={rule.label}
                      onChange={(e) => update(index, { label: e.target.value })}
                      className="mt-0.5 w-full rounded border border-slate-300 px-2 py-1 text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor={`kind-${rule.code}`} className="block text-xs text-slate-500">
                      Kind
                    </label>
                    <select
                      id={`kind-${rule.code}`}
                      value={rule.kind}
                      onChange={(e) => update(index, { kind: e.target.value })}
                      className="mt-0.5 rounded border border-slate-300 px-2 py-1 text-sm"
                    >
                      {KINDS.map((k) => (
                        <option key={k} value={k}>
                          {k.toLowerCase()}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor={`value-${rule.code}`} className="block text-xs text-slate-500">
                      Value
                    </label>
                    <input
                      id={`value-${rule.code}`}
                      type="text"
                      inputMode="decimal"
                      value={rule.value}
                      onChange={(e) => update(index, { value: e.target.value })}
                      className="mt-0.5 w-24 rounded border border-slate-300 px-2 py-1 text-sm tabular-nums"
                    />
                  </div>
                  <p className="min-w-[9rem] pb-1 text-xs text-slate-500">
                    {describe(rule.kind, rule.value)}
                  </p>
                  {REQUIRED_COLOUR_CODES.includes(rule.code) ? (
                    <span className="pb-1 text-xs text-slate-500">required</span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => remove(index)}
                      aria-label={`Remove ${rule.code}`}
                      className="pb-1 text-xs text-red-700 underline focus:outline-none focus-visible:ring-2 focus-visible:ring-red-400"
                    >
                      Remove
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </fieldset>
        ))}
      </div>

      <div className="mt-4 rounded border border-dashed border-slate-300 p-3">
        <h4 className="text-sm font-medium">Add a rule</h4>
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <div>
            <label htmlFor="new-category" className="block text-xs text-slate-500">
              Category
            </label>
            <select
              id="new-category"
              value={draft.category}
              onChange={(e) => setDraft({ ...draft, category: e.target.value })}
              className="mt-0.5 rounded border border-slate-300 px-2 py-1 text-sm"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c.replace(/_/g, ' ').toLowerCase()}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="new-code" className="block text-xs text-slate-500">
              Code ({CODE_PREFIX[draft.category]}:…)
            </label>
            <input
              id="new-code"
              type="text"
              placeholder="FRONT_PAGE"
              value={draft.code}
              onChange={(e) => setDraft({ ...draft, code: e.target.value })}
              className="mt-0.5 w-40 rounded border border-slate-300 px-2 py-1 text-sm"
            />
          </div>
          <div className="min-w-[10rem] flex-1">
            <label htmlFor="new-label" className="block text-xs text-slate-500">
              Label shown to advertisers
            </label>
            <input
              id="new-label"
              type="text"
              value={draft.label}
              onChange={(e) => setDraft({ ...draft, label: e.target.value })}
              className="mt-0.5 w-full rounded border border-slate-300 px-2 py-1 text-sm"
            />
          </div>
          <div>
            <label htmlFor="new-kind" className="block text-xs text-slate-500">
              Kind
            </label>
            <select
              id="new-kind"
              value={draft.kind}
              onChange={(e) => setDraft({ ...draft, kind: e.target.value })}
              className="mt-0.5 rounded border border-slate-300 px-2 py-1 text-sm"
            >
              {KINDS.map((k) => (
                <option key={k} value={k}>
                  {k.toLowerCase()}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="new-value" className="block text-xs text-slate-500">
              Value
            </label>
            <input
              id="new-value"
              type="text"
              inputMode="decimal"
              value={draft.value}
              onChange={(e) => setDraft({ ...draft, value: e.target.value })}
              className="mt-0.5 w-24 rounded border border-slate-300 px-2 py-1 text-sm tabular-nums"
            />
          </div>
          <button
            type="button"
            onClick={add}
            className="rounded border border-slate-400 px-3 py-1.5 text-sm font-medium hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
          >
            Add
          </button>
        </div>
        {addError ? (
          <p role="alert" className="mt-2 text-sm text-red-800">
            {addError}
          </p>
        ) : null}
      </div>
    </div>
  );
}
