'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

export interface TaxRule {
  id: string;
  code: string;
  label: string;
  kind: string;
  value: string;
  effectiveFrom: string;
  isActive: boolean;
}

export function TaxRuleEditor({ rules }: { rules: TaxRule[] }) {
  const router = useRouter();
  const [editing, setEditing] = useState<string | null>(null);
  const [value, setValue] = useState('');
  const [label, setLabel] = useState('');
  const [remarks, setRemarks] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  function open(rule: TaxRule) {
    setEditing(rule.code);
    setValue(rule.value);
    setLabel(rule.label);
    setRemarks('');
    setError(null);
    setNotice(null);
  }

  async function save(code: string) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/tax-rules', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code,
          label,
          kind: 'PERCENT',
          value,
          effectiveFrom: new Date().toISOString().slice(0, 10),
          remarks,
        }),
      });
      const body = await res.json();
      if (!res.ok) {
        setError(body.message ?? 'Could not save');
        return;
      }
      setNotice(`${code} is now ${body.value}%. The previous value is kept in the audit log.`);
      setEditing(null);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-6">
      {notice ? (
        <p role="status" className="mb-4 rounded border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
          {notice}
        </p>
      ) : null}

      <ul className="space-y-3">
        {rules.map((rule) => (
          <li key={rule.id} className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="font-medium">
                  {rule.code}{' '}
                  <span className="ml-2 tabular-nums text-slate-700">
                    {Number(rule.value)}
                    {rule.kind === 'PERCENT' ? '%' : ''}
                  </span>
                </p>
                <p className="mt-0.5 text-xs text-slate-500">{rule.label}</p>
                <p className="mt-0.5 text-xs text-slate-400">
                  effective {rule.effectiveFrom} · {rule.isActive ? 'active' : 'inactive'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => (editing === rule.code ? setEditing(null) : open(rule))}
                aria-expanded={editing === rule.code}
                className="rounded border border-slate-300 px-2 py-1 text-xs hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
              >
                {editing === rule.code ? 'Cancel' : 'Change rate'}
              </button>
            </div>

            {editing === rule.code ? (
              <div className="mt-3 border-t border-slate-100 pt-3">
                <div className="flex flex-wrap gap-3">
                  <div>
                    <label htmlFor={`value-${rule.id}`} className="block text-sm font-medium">
                      Rate (%)
                    </label>
                    <input
                      id={`value-${rule.id}`}
                      type="text"
                      inputMode="decimal"
                      value={value}
                      onChange={(e) => setValue(e.target.value)}
                      className="mt-1 w-28 rounded border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div className="min-w-[16rem] flex-1">
                    <label htmlFor={`label-${rule.id}`} className="block text-sm font-medium">
                      Label
                    </label>
                    <input
                      id={`label-${rule.id}`}
                      type="text"
                      value={label}
                      onChange={(e) => setLabel(e.target.value)}
                      className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                </div>
                <div className="mt-3">
                  <label htmlFor={`remarks-${rule.id}`} className="block text-sm font-medium">
                    Reason (recorded in the audit log)
                  </label>
                  <input
                    id={`remarks-${rule.id}`}
                    type="text"
                    value={remarks}
                    onChange={(e) => setRemarks(e.target.value)}
                    className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>

                {error ? (
                  <p role="alert" className="mt-3 rounded bg-red-50 px-3 py-2 text-sm text-red-800">
                    {error}
                  </p>
                ) : null}

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => save(rule.code)}
                  className="mt-3 rounded bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 focus-visible:ring-offset-2"
                >
                  {busy ? 'Saving…' : 'Save'}
                </button>
              </div>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
