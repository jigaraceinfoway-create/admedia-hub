'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { EditionSummary, PriceBreakdown } from '@app/types';
import { formatINR } from '@/lib/money';

const POSITIONS = ['ANY_PAGE', 'PAGE_3', 'BACK_PAGE', 'FRONT_PAGE'] as const;
const COLOURS = [
  { value: 'BW', label: 'Black & white' },
  { value: 'TWO_COLOUR', label: '2-colour' },
  { value: 'FOUR_COLOUR', label: '4-colour' },
] as const;

interface Line {
  editionId: string;
  widthCm: string;
  heightCm: string;
  position: string;
}

export function BookingWizard({
  editions,
  campaignId,
}: {
  editions: readonly EditionSummary[];
  campaignId: string | null;
}) {
  const router = useRouter();
  const [lines, setLines] = useState<Line[]>([]);
  const [colour, setColour] = useState<string>('FOUR_COLOUR');
  const [publicationDate, setPublicationDate] = useState('2026-09-20');
  const [breakdown, setBreakdown] = useState<PriceBreakdown | null>(null);
  const [pricingError, setPricingError] = useState<string | null>(null);
  const [pricing, setPricing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Debounced AND cancellable: adding five publications must not fire five
  // overlapping requests that resolve out of order (AGENTS.md §3.6).
  const abortRef = useRef<AbortController | null>(null);

  const recalculate = useCallback(async () => {
    abortRef.current?.abort();
    if (lines.length === 0) {
      setBreakdown(null);
      setPricingError(null);
      return;
    }
    const controller = new AbortController();
    abortRef.current = controller;
    setPricing(true);
    try {
      const res = await fetch('/api/pricing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({ lines, colour, publicationDate }),
      });
      const body = await res.json();
      if (!res.ok) {
        setPricingError(body.message ?? 'Could not price this booking');
        setBreakdown(null);
        return;
      }
      setPricingError(null);
      setBreakdown(body as PriceBreakdown);
    } catch (error) {
      if ((error as Error).name !== 'AbortError') {
        setPricingError('Pricing service unreachable');
      }
    } finally {
      if (!controller.signal.aborted) setPricing(false);
    }
  }, [lines, colour, publicationDate]);

  useEffect(() => {
    const timer = setTimeout(recalculate, 300);
    return () => clearTimeout(timer);
  }, [recalculate]);

  function addLine(editionId: string) {
    if (lines.some((l) => l.editionId === editionId)) return;
    setLines((prev) => [...prev, { editionId, widthCm: '10', heightCm: '4', position: 'ANY_PAGE' }]);
  }

  function updateLine(index: number, patch: Partial<Line>) {
    setLines((prev) => prev.map((l, i) => (i === index ? { ...l, ...patch } : l)));
  }

  function removeLine(index: number) {
    setLines((prev) => prev.filter((_, i) => i !== index));
  }

  async function submit() {
    if (!campaignId) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const res = await fetch('/api/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          campaignId,
          adType: 'DISPLAY',
          colour,
          publicationDate,
          lines,
        }),
      });
      const body = await res.json();
      if (!res.ok) {
        setSubmitError(body.message ?? 'Could not create the booking');
        return;
      }
      router.push('/bookings');
      router.refresh();
    } finally {
      setSubmitting(false);
    }
  }

  const nameFor = (id: string) => {
    const e = editions.find((x) => x.id === id);
    return e ? `${e.publicationName} — ${e.editionName}` : id;
  };

  return (
    <div className="mt-6 grid gap-8 lg:grid-cols-[1fr_22rem]">
      <section>
        <h2 className="text-lg font-semibold">1 · Choose publications</h2>
        <div className="mt-3 overflow-x-auto rounded-lg border border-slate-200 bg-white">
          <table className="w-full min-w-[34rem] text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-100 text-xs uppercase tracking-wide text-slate-600">
              <tr>
                <th scope="col" className="px-4 py-2">Publication</th>
                <th scope="col" className="px-4 py-2">City</th>
                <th scope="col" className="px-4 py-2 text-right">Circulation</th>
                <th scope="col" className="px-4 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {editions.map((e) => {
                const added = lines.some((l) => l.editionId === e.id);
                return (
                  <tr key={e.id}>
                    <th scope="row" className="px-4 py-2 font-medium">
                      {e.publicationName} — {e.editionName}
                    </th>
                    <td className="px-4 py-2">{e.city}</td>
                    <td className="px-4 py-2 text-right tabular-nums">
                      {new Intl.NumberFormat('en-IN').format(e.circulation)}
                    </td>
                    <td className="px-4 py-2 text-right">
                      <button
                        type="button"
                        onClick={() => addLine(e.id)}
                        disabled={added || !e.hasActiveRateCard}
                        className="rounded border border-slate-300 px-2 py-1 text-xs disabled:opacity-40 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
                      >
                        {added ? 'Added' : e.hasActiveRateCard ? 'Add' : 'No rate card'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <h2 className="mt-8 text-lg font-semibold">2 · Configure</h2>
        <div className="mt-3 flex flex-wrap gap-4">
          <div>
            <label htmlFor="colour" className="block text-sm font-medium">Colour</label>
            <select
              id="colour"
              value={colour}
              onChange={(e) => setColour(e.target.value)}
              className="mt-1 rounded border border-slate-300 px-3 py-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
            >
              {COLOURS.map((c) => (
                <option key={c.value} value={c.value}>{c.label}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="pubdate" className="block text-sm font-medium">Publication date</label>
            <input
              id="pubdate"
              type="date"
              value={publicationDate}
              onChange={(e) => setPublicationDate(e.target.value)}
              className="mt-1 rounded border border-slate-300 px-3 py-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
            />
          </div>
        </div>

        {lines.length > 0 ? (
          <div className="mt-4 space-y-3">
            {lines.map((line, i) => (
              <div key={line.editionId} className="rounded border border-slate-200 bg-white p-3">
                <div className="flex items-start justify-between gap-3">
                  <p className="text-sm font-medium">{nameFor(line.editionId)}</p>
                  <button
                    type="button"
                    onClick={() => removeLine(i)}
                    className="text-xs text-red-700 underline focus:outline-none focus-visible:ring-2 focus-visible:ring-red-400"
                  >
                    Remove
                  </button>
                </div>
                <div className="mt-2 flex flex-wrap gap-3">
                  <label className="text-xs">
                    Width (cm)
                    <input
                      type="text"
                      inputMode="decimal"
                      value={line.widthCm}
                      onChange={(e) => updateLine(i, { widthCm: e.target.value })}
                      className="mt-0.5 block w-24 rounded border border-slate-300 px-2 py-1 text-sm"
                    />
                  </label>
                  <label className="text-xs">
                    Height (cm)
                    <input
                      type="text"
                      inputMode="decimal"
                      value={line.heightCm}
                      onChange={(e) => updateLine(i, { heightCm: e.target.value })}
                      className="mt-0.5 block w-24 rounded border border-slate-300 px-2 py-1 text-sm"
                    />
                  </label>
                  <label className="text-xs">
                    Position
                    <select
                      value={line.position}
                      onChange={(e) => updateLine(i, { position: e.target.value })}
                      className="mt-0.5 block rounded border border-slate-300 px-2 py-1 text-sm"
                    >
                      {POSITIONS.map((p) => (
                        <option key={p} value={p}>{p.replace(/_/g, ' ')}</option>
                      ))}
                    </select>
                  </label>
                </div>
              </div>
            ))}
          </div>
        ) : null}
      </section>

      <aside className="lg:sticky lg:top-6 lg:self-start">
        <h2 className="text-lg font-semibold">3 · Price</h2>
        <div className="mt-3 rounded-lg border border-slate-200 bg-white p-4" aria-live="polite">
          {lines.length === 0 ? (
            <p className="text-sm text-slate-600">Add a publication to see pricing.</p>
          ) : pricingError ? (
            <p role="alert" className="text-sm text-red-800">{pricingError}</p>
          ) : !breakdown ? (
            <p className="text-sm text-slate-500">{pricing ? 'Calculating…' : 'Waiting…'}</p>
          ) : (
            <>
              <ul className="space-y-2 text-sm">
                {breakdown.lineItems.map((li) => (
                  <li key={li.outletId} className="border-b border-slate-100 pb-2">
                    <p className="font-medium">{li.outletName}</p>
                    <p className="text-xs text-slate-500">{li.quantity}</p>
                    <div className="mt-1 flex justify-between">
                      <span className="text-slate-600">Base</span>
                      <span className="tabular-nums">{formatINR(li.baseAmount)}</span>
                    </div>
                    {li.premiums.map((p) => (
                      <div key={p.code} className="flex justify-between text-xs text-slate-500">
                        <span>{p.label} ({p.rule})</span>
                        <span className="tabular-nums">{formatINR(p.amount)}</span>
                      </div>
                    ))}
                    <div className="mt-1 flex justify-between font-medium">
                      <span>Line total</span>
                      <span className="tabular-nums">{formatINR(li.lineTotal)}</span>
                    </div>
                  </li>
                ))}
              </ul>
              <dl className="mt-3 space-y-1 text-sm">
                <div className="flex justify-between"><dt>Subtotal</dt><dd className="tabular-nums">{formatINR(breakdown.taxableAmount)}</dd></div>
                {breakdown.taxRules.map((t) => (
                  <div key={t.code} className="flex justify-between text-xs text-slate-500">
                    <dt>{t.label.split('[')[0].trim()}</dt>
                    <dd className="tabular-nums">{formatINR(t.amount)}</dd>
                  </div>
                ))}
                <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-semibold">
                  <dt>Total</dt>
                  <dd className="tabular-nums">{formatINR(breakdown.total)}</dd>
                </div>
              </dl>
            </>
          )}
        </div>

        {submitError ? (
          <p role="alert" className="mt-3 rounded bg-red-50 px-3 py-2 text-sm text-red-800">{submitError}</p>
        ) : null}

        <button
          type="button"
          onClick={submit}
          disabled={!breakdown || submitting || !campaignId}
          className="mt-4 w-full rounded bg-slate-900 px-4 py-2 font-medium text-white disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 focus-visible:ring-offset-2"
        >
          {submitting ? 'Creating…' : 'Create booking'}
        </button>
        {!campaignId ? (
          <p className="mt-2 text-xs text-slate-500">No campaign available for your account.</p>
        ) : null}
      </aside>
    </div>
  );
}
