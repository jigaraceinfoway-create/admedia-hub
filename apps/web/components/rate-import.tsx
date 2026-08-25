'use client';

import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { formatINR } from '@/lib/money';

interface ImportRow {
  sheetRow: number;
  edition: string;
  editionId: string | null;
  effectiveFrom: string;
  publishedRate: string;
  procurementRate: string;
  sellingRate: string;
  marginPerUnit: string;
  currentVersion: number | null;
  newVersion: number | null;
  ruleCount: number;
  rulesCarriedForward: boolean;
  problems: string[];
}

interface WorkbookProblem {
  sheet: string;
  row: number;
  message: string;
}

interface Preview {
  checksum: string;
  totalRows: number;
  applicable: number;
  rejected: number;
  workbookProblems: WorkbookProblem[];
  rows: ImportRow[];
}

/**
 * Base64 without blowing the stack.
 *
 * `String.fromCharCode(...bytes)` throws on anything past a few hundred KB,
 * which is well inside the range of a real rate workbook.
 */
async function toBase64(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(binary);
}

export function RateImport() {
  const router = useRouter();
  const fileInput = useRef<HTMLInputElement>(null);

  const [open, setOpen] = useState(false);
  const [fileName, setFileName] = useState<string | null>(null);
  const [content, setContent] = useState<string | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  function reset() {
    setFileName(null);
    setContent(null);
    setPreview(null);
    setError(null);
    if (fileInput.current) fileInput.current.value = '';
  }

  async function choose(file: File | undefined) {
    if (!file) return;
    setError(null);
    setNotice(null);
    setPreview(null);
    setFileName(file.name);
    setBusy(true);
    try {
      const base64 = await toBase64(file);
      setContent(base64);
      const res = await fetch('/api/admin/rate-cards/import/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contentBase64: base64, fileName: file.name }),
      });
      const body = await res.json();
      if (!res.ok) {
        setError(body.message ?? 'Could not read the workbook');
        return;
      }
      setPreview(body as Preview);
    } catch {
      setError('Could not read that file.');
    } finally {
      setBusy(false);
    }
  }

  async function commit() {
    if (!content || !preview) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/rate-cards/import/commit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contentBase64: content, checksum: preview.checksum }),
      });
      const body = await res.json();
      if (!res.ok) {
        setError(body.message ?? 'Could not import');
        return;
      }
      setNotice(
        `Published ${body.published} new rate-card version(s). Previous versions are untouched, ` +
          `so bookings already made keep the rate they were priced at.`,
      );
      reset();
      setOpen(false);
      router.refresh();
    } catch {
      setError('Could not reach the server.');
    } finally {
      setBusy(false);
    }
  }

  const blocked =
    !preview || preview.rejected > 0 || preview.workbookProblems.length > 0 || preview.applicable === 0;

  return (
    <section className="mt-6 rounded-lg border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-baseline gap-x-3">
        <h2 className="font-semibold">Import from Excel</h2>
        <a
          href="/api/admin/rate-cards/import/template"
          className="text-sm underline underline-offset-2"
        >
          Download the template
        </a>
        <button
          type="button"
          onClick={() => {
            setOpen(!open);
            if (open) reset();
          }}
          aria-expanded={open}
          className="ml-auto rounded border border-slate-300 px-2 py-1 text-xs hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
        >
          {open ? 'Cancel' : 'Upload a workbook'}
        </button>
      </div>
      <p className="mt-1 text-sm text-slate-600">
        The template comes pre-filled with every edition and its current rates. Change the numbers,
        upload it, and review what would happen before anything is published.
      </p>

      {notice ? (
        <p role="status" className="mt-3 rounded border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
          {notice}
        </p>
      ) : null}

      {open ? (
        <div className="mt-3 border-t border-slate-200 pt-3">
          <label htmlFor="workbook" className="block text-sm font-medium">
            Workbook (.xlsx)
          </label>
          <input
            id="workbook"
            ref={fileInput}
            type="file"
            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            onChange={(e) => choose(e.target.files?.[0])}
            disabled={busy}
            className="mt-1 block w-full text-sm file:mr-3 file:rounded file:border file:border-slate-300 file:bg-slate-50 file:px-3 file:py-1.5 file:text-sm"
          />
          {fileName ? <p className="mt-2 text-sm text-slate-600">{fileName}</p> : null}

          {busy && !preview ? <p className="mt-3 text-sm text-slate-500">Reading the workbook…</p> : null}

          {error ? (
            <p role="alert" className="mt-3 rounded border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-900">
              {error}
            </p>
          ) : null}

          {preview ? (
            <div className="mt-4">
              <p className="text-sm">
                <strong>{preview.applicable}</strong> row(s) ready
                {preview.rejected > 0 ? (
                  <>
                    , <strong className="text-red-800">{preview.rejected}</strong> with problems
                  </>
                ) : null}
                . Nothing has been changed yet.
              </p>

              {preview.workbookProblems.length > 0 ? (
                <ul role="alert" className="mt-3 space-y-1 rounded border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-900">
                  {preview.workbookProblems.map((p, i) => (
                    <li key={i}>
                      {p.sheet}
                      {p.row > 0 ? ` row ${p.row}` : ''}: {p.message}
                    </li>
                  ))}
                </ul>
              ) : null}

              {preview.rows.length > 0 ? (
                <div className="mt-3 overflow-x-auto rounded border border-slate-200">
                  <table className="w-full min-w-[52rem] text-left text-sm">
                    <caption className="sr-only">What this import would publish</caption>
                    <thead className="border-b border-slate-200 bg-slate-100 text-xs uppercase tracking-wide text-slate-600">
                      <tr>
                        <th scope="col" className="px-3 py-2">Row</th>
                        <th scope="col" className="px-3 py-2">Edition</th>
                        <th scope="col" className="px-3 py-2">Effective</th>
                        <th scope="col" className="px-3 py-2 text-right">Selling</th>
                        <th scope="col" className="px-3 py-2 text-right">Margin</th>
                        <th scope="col" className="px-3 py-2 text-right">Version</th>
                        <th scope="col" className="px-3 py-2">Premiums</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {preview.rows.map((row) => (
                        <tr
                          key={row.sheetRow}
                          className={row.problems.length > 0 ? 'bg-red-50 align-top' : 'align-top'}
                        >
                          <td className="px-3 py-2 tabular-nums">{row.sheetRow}</td>
                          <td className="px-3 py-2">
                            {row.edition}
                            {row.problems.length > 0 ? (
                              <ul className="mt-1 space-y-0.5 text-xs text-red-800">
                                {row.problems.map((p) => (
                                  <li key={p}>{p}</li>
                                ))}
                              </ul>
                            ) : null}
                          </td>
                          <td className="px-3 py-2 tabular-nums">{row.effectiveFrom}</td>
                          <td className="px-3 py-2 text-right tabular-nums">
                            {formatINR(row.sellingRate)}
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums">
                            {formatINR(row.marginPerUnit)}
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums">
                            {row.newVersion === null ? (
                              <span className="text-slate-400">—</span>
                            ) : (
                              <>
                                v{row.currentVersion} &rarr; <strong>v{row.newVersion}</strong>
                              </>
                            )}
                          </td>
                          <td className="px-3 py-2 text-xs text-slate-600">
                            {row.rulesCarriedForward
                              ? `${row.ruleCount} carried forward`
                              : `${row.ruleCount} from the sheet`}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}

              {blocked ? (
                <p className="mt-3 text-sm text-red-800">
                  {preview.applicable === 0 && preview.rejected === 0
                    ? 'Nothing to import.'
                    : 'Fix every problem above and upload again. An import applies in full or not at all, so partial rows are never published.'}
                </p>
              ) : (
                <p className="mt-3 text-sm text-slate-600">
                  Publishing creates a new version per row. No existing version is modified, so
                  bookings already made keep the rate they were priced at.
                </p>
              )}

              <button
                type="button"
                disabled={busy || blocked}
                onClick={commit}
                className="mt-3 rounded bg-slate-900 px-4 py-2 font-medium text-white disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 focus-visible:ring-offset-2"
              >
                {busy ? 'Publishing…' : `Publish ${preview.applicable} rate card(s)`}
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
