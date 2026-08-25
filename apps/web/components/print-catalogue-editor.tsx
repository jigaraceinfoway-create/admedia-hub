'use client';

import { useState } from 'react';
import {
  Feedback,
  Panel,
  SaveButton,
  UnconfirmedNote,
  useMasterDataSave,
} from '@/components/master-data-form';

export interface AdSize {
  id: string;
  code: string;
  label: string;
  widthCm: string;
  heightCm: string;
  isFullPage: boolean;
  isActive: boolean;
}

export interface PageProfileRow {
  editionId: string;
  publication: string;
  edition: string;
  city: string;
  profile: { columnsPerPage: number; columnWidthCm: string; pageHeightCm: string } | null;
  pageCapacityCcm: string | null;
}

export interface AdTypeRow {
  id: string;
  code: string;
  label: string;
  isActive: boolean;
  bookingsUsingThisType: number;
}

export interface HolidayRow {
  id: string;
  date: string;
  name: string;
  isBlocked: boolean;
}

export function PrintCatalogueEditor({
  sizes,
  profiles,
  adTypes,
  holidays,
}: {
  sizes: AdSize[];
  profiles: PageProfileRow[];
  adTypes: AdTypeRow[];
  holidays: HolidayRow[];
}) {
  const { busy, error, notice, save } = useMasterDataSave();

  return (
    <div>
      <Feedback error={error} notice={notice} />
      <PageGeometry profiles={profiles} busy={busy} save={save} />
      <AdSizes sizes={sizes} busy={busy} save={save} />
      <AdTypes adTypes={adTypes} busy={busy} save={save} />
      <Holidays holidays={holidays} busy={busy} save={save} />
    </div>
  );
}

type Save = ReturnType<typeof useMasterDataSave>['save'];

function PageGeometry({
  profiles,
  busy,
  save,
}: {
  profiles: PageProfileRow[];
  busy: boolean;
  save: Save;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const [form, setForm] = useState({ columnsPerPage: '8', columnWidthCm: '4', pageHeightCm: '50' });

  function edit(row: PageProfileRow) {
    setOpen(row.editionId);
    setForm({
      columnsPerPage: String(row.profile?.columnsPerPage ?? 8),
      columnWidthCm: row.profile?.columnWidthCm ?? '4',
      pageHeightCm: row.profile?.pageHeightCm ?? '50',
    });
  }

  const previewCapacity = Number(form.columnsPerPage) * Number(form.pageHeightCm);

  return (
    <Panel
      title="Page geometry"
      description="Columns, column width and page depth per edition. This is what turns an ad's centimetres into the column-centimetres that consume a page, so it decides how much can be sold on any date."
    >
      <UnconfirmedNote>
        SRS GAP: no page geometry is specified anywhere in the requirements. The seeded values are
        placeholders and need the publisher&rsquo;s real figures before launch.
      </UnconfirmedNote>

      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[44rem] text-left text-sm">
          <caption className="sr-only">Page geometry by edition</caption>
          <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th scope="col" className="py-2">Edition</th>
              <th scope="col" className="py-2 text-right">Columns</th>
              <th scope="col" className="py-2 text-right">Column width</th>
              <th scope="col" className="py-2 text-right">Page depth</th>
              <th scope="col" className="py-2 text-right">Page holds</th>
              <th scope="col" className="py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {profiles.map((row) => (
              <tr key={row.editionId}>
                <th scope="row" className="py-2 font-medium">
                  {row.publication}
                  <span className="block text-xs font-normal text-slate-500">
                    {row.edition} · {row.city}
                  </span>
                </th>
                <td className="py-2 text-right tabular-nums">{row.profile?.columnsPerPage ?? '—'}</td>
                <td className="py-2 text-right tabular-nums">
                  {row.profile ? `${row.profile.columnWidthCm} cm` : '—'}
                </td>
                <td className="py-2 text-right tabular-nums">
                  {row.profile ? `${row.profile.pageHeightCm} cm` : '—'}
                </td>
                <td className="py-2 text-right tabular-nums">
                  {row.pageCapacityCcm ? `${row.pageCapacityCcm} ccm` : '—'}
                </td>
                <td className="py-2 text-right">
                  <button
                    type="button"
                    onClick={() => (open === row.editionId ? setOpen(null) : edit(row))}
                    aria-expanded={open === row.editionId}
                    className="rounded border border-slate-300 px-2 py-1 text-xs hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
                  >
                    {open === row.editionId ? 'Cancel' : 'Edit'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {open ? (
        <div className="mt-3 border-t border-slate-200 pt-3">
          <div className="flex flex-wrap items-end gap-3">
            {(
              [
                ['columnsPerPage', 'Columns per page'],
                ['columnWidthCm', 'Column width (cm)'],
                ['pageHeightCm', 'Page depth (cm)'],
              ] as const
            ).map(([key, label]) => (
              <div key={key}>
                <label htmlFor={key} className="block text-sm font-medium">
                  {label}
                </label>
                <input
                  id={key}
                  type="text"
                  inputMode="decimal"
                  value={form[key]}
                  onChange={(e) => setForm({ ...form, [key]: e.target.value })}
                  className="mt-1 w-32 rounded border border-slate-300 px-3 py-2 text-sm tabular-nums"
                />
              </div>
            ))}
          </div>

          <p className="mt-3 text-sm text-slate-600">
            A page would hold{' '}
            <strong className="tabular-nums">
              {Number.isFinite(previewCapacity) ? previewCapacity.toFixed(2) : '—'} column-cm
            </strong>
            . Dates already booked have their remaining space recalculated; a change that would
            oversell one of them is refused.
          </p>

          <SaveButton
            busy={busy}
            onClick={() =>
              save(
                `page-profiles/${open}`,
                'PUT',
                {
                  columnsPerPage: Number(form.columnsPerPage),
                  columnWidthCm: form.columnWidthCm,
                  pageHeightCm: form.pageHeightCm,
                },
                (result) =>
                  `Saved. A page now holds ${result.pageCapacityCcm} column-cm, and ` +
                  `${result.inventoryRowsRecomputed} future date(s) were recalculated.`,
              ).then((ok) => {
                if (ok) setOpen(null);
              })
            }
          >
            Save geometry
          </SaveButton>
        </div>
      ) : null}
    </Panel>
  );
}

function AdSizes({ sizes, busy, save }: { sizes: AdSize[]; busy: boolean; save: Save }) {
  const blank = { code: '', label: '', widthCm: '', heightCm: '', isFullPage: false };
  const [form, setForm] = useState(blank);
  const [open, setOpen] = useState(false);

  function edit(size: AdSize) {
    setOpen(true);
    setForm({
      code: size.code,
      label: size.label,
      widthCm: size.widthCm,
      heightCm: size.heightCm,
      isFullPage: size.isFullPage,
    });
  }

  return (
    <Panel
      title="Ad size presets"
      description="Shortcuts an advertiser picks instead of measuring. A booking stores its own dimensions, so changing a preset never restates a booking already made."
    >
      <UnconfirmedNote>
        SRS GAP: the specification lists an ad-sizes master but never states the dimensions. Every
        seeded value is a placeholder.
      </UnconfirmedNote>

      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[40rem] text-left text-sm">
          <caption className="sr-only">Ad size presets</caption>
          <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th scope="col" className="py-2">Code</th>
              <th scope="col" className="py-2">Label</th>
              <th scope="col" className="py-2 text-right">Size</th>
              <th scope="col" className="py-2">Status</th>
              <th scope="col" className="py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {sizes.map((s) => (
              <tr key={s.id} className={s.isActive ? '' : 'text-slate-400'}>
                <th scope="row" className="py-2 font-mono text-xs">{s.code}</th>
                <td className="py-2">{s.label}</td>
                <td className="py-2 text-right tabular-nums">
                  {s.widthCm} &times; {s.heightCm} cm
                </td>
                <td className="py-2">
                  {s.isFullPage ? 'full page' : s.isActive ? 'active' : 'retired'}
                </td>
                <td className="py-2 text-right">
                  <button
                    type="button"
                    onClick={() => edit(s)}
                    className="rounded border border-slate-300 px-2 py-1 text-xs hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
                  >
                    Edit
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <button
        type="button"
        onClick={() => {
          setForm(blank);
          setOpen(!open);
        }}
        aria-expanded={open}
        className="mt-3 rounded border border-slate-300 px-2 py-1 text-xs hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
      >
        {open ? 'Cancel' : 'Add a size'}
      </button>

      {open ? (
        <div className="mt-3 border-t border-slate-200 pt-3">
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label htmlFor="size-code" className="block text-sm font-medium">Code</label>
              <input
                id="size-code"
                type="text"
                placeholder="QUARTER_PAGE"
                value={form.code}
                onChange={(e) =>
                  setForm({ ...form, code: e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, '_') })
                }
                className="mt-1 w-44 rounded border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="min-w-[12rem] flex-1">
              <label htmlFor="size-label" className="block text-sm font-medium">Label</label>
              <input
                id="size-label"
                type="text"
                value={form.label}
                onChange={(e) => setForm({ ...form, label: e.target.value })}
                className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="size-width" className="block text-sm font-medium">Width (cm)</label>
              <input
                id="size-width"
                type="text"
                inputMode="decimal"
                value={form.widthCm}
                onChange={(e) => setForm({ ...form, widthCm: e.target.value })}
                className="mt-1 w-24 rounded border border-slate-300 px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="size-height" className="block text-sm font-medium">Height (cm)</label>
              <input
                id="size-height"
                type="text"
                inputMode="decimal"
                value={form.heightCm}
                onChange={(e) => setForm({ ...form, heightCm: e.target.value })}
                className="mt-1 w-24 rounded border border-slate-300 px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <label className="flex items-center gap-2 pb-2 text-sm">
              <input
                type="checkbox"
                checked={form.isFullPage}
                onChange={(e) => setForm({ ...form, isFullPage: e.target.checked })}
                className="h-4 w-4"
              />
              Full page
            </label>
          </div>

          <div className="flex gap-2">
            <SaveButton
              busy={busy}
              disabled={!form.code || !form.widthCm || !form.heightCm}
              onClick={() =>
                save('ad-sizes', 'POST', { ...form, isActive: true }, () =>
                  `${form.code} saved.`,
                ).then((ok) => {
                  if (ok) setOpen(false);
                })
              }
            >
              Save size
            </SaveButton>
            <button
              type="button"
              disabled={busy || !form.code}
              onClick={() =>
                save('ad-sizes', 'POST', { ...form, isActive: false }, () =>
                  `${form.code} retired. It stays in the catalogue for historical bookings.`,
                ).then((ok) => {
                  if (ok) setOpen(false);
                })
              }
              className="mt-4 rounded border border-slate-400 px-4 py-2 text-sm disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
            >
              Retire this size
            </button>
          </div>
        </div>
      ) : null}
    </Panel>
  );
}

function AdTypes({ adTypes, busy, save }: { adTypes: AdTypeRow[]; busy: boolean; save: Save }) {
  const [labels, setLabels] = useState<Record<string, string>>({});

  return (
    <Panel
      title="Ad types"
      description="Retired rather than deleted: bookings reference the type, so removing one would strip the label off every historical booking of that kind."
    >
      <ul className="mt-3 space-y-2">
        {adTypes.map((t) => (
          <li key={t.id} className="flex flex-wrap items-end gap-2">
            <div className="min-w-[14rem] flex-1">
              <label htmlFor={`type-${t.id}`} className="block text-xs text-slate-500">
                {t.code} · {t.bookingsUsingThisType} booking(s)
              </label>
              <input
                id={`type-${t.id}`}
                type="text"
                value={labels[t.id] ?? t.label}
                onChange={(e) => setLabels({ ...labels, [t.id]: e.target.value })}
                className="mt-0.5 w-full rounded border border-slate-300 px-2 py-1 text-sm"
              />
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                save(
                  `ad-types/${t.id}`,
                  'PUT',
                  { label: labels[t.id] ?? t.label, isActive: t.isActive },
                  () => `${t.code} updated.`,
                )
              }
              className="rounded border border-slate-400 px-3 py-1.5 text-sm hover:bg-slate-50 disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
            >
              Save
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                save(
                  `ad-types/${t.id}`,
                  'PUT',
                  { label: labels[t.id] ?? t.label, isActive: !t.isActive },
                  () => `${t.code} is now ${t.isActive ? 'retired' : 'active'}.`,
                )
              }
              className="rounded border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-50 disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
            >
              {t.isActive ? 'Retire' : 'Reinstate'}
            </button>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function Holidays({
  holidays,
  busy,
  save,
}: {
  holidays: HolidayRow[];
  busy: boolean;
  save: Save;
}) {
  const [form, setForm] = useState({ date: '', name: '', isBlocked: true });

  return (
    <Panel
      title="Holidays and blocked dates"
      description="A blocked date cannot be booked at all. An unblocked entry only annotates the calendar. Blocking a date that has live bookings is refused — those bookings would point at a date the system says is unbookable."
    >
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[32rem] text-left text-sm">
          <caption className="sr-only">Holidays and blocked dates</caption>
          <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th scope="col" className="py-2">Date</th>
              <th scope="col" className="py-2">Name</th>
              <th scope="col" className="py-2">Bookable</th>
              <th scope="col" className="py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {holidays.map((h) => (
              <tr key={h.id}>
                <th scope="row" className="py-2 font-medium tabular-nums">{h.date}</th>
                <td className="py-2">{h.name}</td>
                <td className="py-2">
                  {h.isBlocked ? (
                    <span className="rounded bg-red-100 px-2 py-0.5 text-xs text-red-900">blocked</span>
                  ) : (
                    <span className="text-slate-600">yes</span>
                  )}
                </td>
                <td className="py-2 text-right">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      save(
                        'holidays',
                        'POST',
                        { date: h.date, name: h.name, isBlocked: !h.isBlocked },
                        () => `${h.date} is now ${h.isBlocked ? 'bookable' : 'blocked'}.`,
                      )
                    }
                    className="rounded border border-slate-300 px-2 py-1 text-xs hover:bg-slate-50 disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
                  >
                    {h.isBlocked ? 'Unblock' : 'Block'}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      save(`holidays/${h.id}`, 'DELETE', null, () => `${h.date} removed.`)
                    }
                    className="ml-2 text-xs text-red-700 underline disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-400"
                  >
                    Delete
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="mt-4 rounded border border-dashed border-slate-300 p-3">
        <h3 className="text-sm font-medium">Add a date</h3>
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <div>
            <label htmlFor="holiday-date" className="block text-xs text-slate-500">Date</label>
            <input
              id="holiday-date"
              type="date"
              value={form.date}
              onChange={(e) => setForm({ ...form, date: e.target.value })}
              className="mt-0.5 rounded border border-slate-300 px-2 py-1 text-sm"
            />
          </div>
          <div className="min-w-[12rem] flex-1">
            <label htmlFor="holiday-name" className="block text-xs text-slate-500">Name</label>
            <input
              id="holiday-name"
              type="text"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="mt-0.5 w-full rounded border border-slate-300 px-2 py-1 text-sm"
            />
          </div>
          <label className="flex items-center gap-2 pb-1.5 text-sm">
            <input
              type="checkbox"
              checked={form.isBlocked}
              onChange={(e) => setForm({ ...form, isBlocked: e.target.checked })}
              className="h-4 w-4"
            />
            Block booking
          </label>
          <button
            type="button"
            disabled={busy || !form.date || !form.name}
            onClick={() =>
              save('holidays', 'POST', form, () => `${form.date} added.`).then((ok) => {
                if (ok) setForm({ date: '', name: '', isBlocked: true });
              })
            }
            className="rounded border border-slate-400 px-3 py-1.5 text-sm font-medium hover:bg-slate-50 disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
          >
            Add
          </button>
        </div>
      </div>
    </Panel>
  );
}
