'use client';

import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';

/** Extensions are a UX hint only; the server verifies by magic bytes (§5.4). */
const ACCEPT_EXTENSIONS = '.pdf,.jpg,.jpeg,.png,.psd,.ai,.mp4,.mov,.mp3,.wav';

export interface CreativeVersion {
  id: string;
  versionNumber: number;
  status: string;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  uploadedAt: string;
  lockedAt: string | null;
  downloadUrl: string;
  uploadedBy: { fullName: string; role: string };
  approvals: {
    decision: string;
    comments: string | null;
    decidedAt: string;
    decidedBy: { fullName: string };
  }[];
}

const STATUS_STYLE: Record<string, string> = {
  LOCKED: 'bg-emerald-100 text-emerald-900',
  REVISION_REQUESTED: 'bg-amber-100 text-amber-900',
  UNDER_INTERNAL_REVIEW: 'bg-slate-100 text-slate-800',
  AWAITING_ADVERTISER: 'bg-blue-100 text-blue-900',
  DRAFT: 'bg-slate-100 text-slate-800',
};

/** Read a File into base64 without pulling the whole thing through a string. */
function toBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      // Strip the "data:<mime>;base64," prefix.
      resolve(result.slice(result.indexOf(',') + 1));
    };
    reader.onerror = () => reject(new Error('Could not read the file'));
    reader.readAsDataURL(file);
  });
}

export function CreativeManager({
  bookingId,
  versions,
  canUpload,
  canDecide,
  maxUploadMb,
  acceptedMimeTypes,
}: {
  bookingId: string;
  versions: CreativeVersion[];
  canUpload: boolean;
  canDecide: boolean;
  /** Served by the API so this cannot drift from what the server enforces. */
  maxUploadMb: number;
  acceptedMimeTypes: string[];
}) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [comments, setComments] = useState('');

  const hasLocked = versions.some((v) => v.status === 'LOCKED');
  const latest = versions[versions.length - 1];

  async function upload(event: React.FormEvent) {
    event.preventDefault();
    const file = fileRef.current?.files?.[0];
    if (!file) {
      setError('Choose a file first.');
      return;
    }
    if (file.size > maxUploadMb * 1024 * 1024) {
      setError(
        `That file is ${(file.size / 1024 / 1024).toFixed(1)} MB. The limit is ${maxUploadMb} MB.`,
      );
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const contentBase64 = await toBase64(file);
      const res = await fetch('/api/creative/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bookingId,
          fileName: file.name,
          // Browsers sometimes send an empty type; the server verifies the real
          // format by magic bytes regardless.
          mimeType: file.type || 'application/pdf',
          contentBase64,
        }),
      });
      const body = await res.json();
      if (!res.ok) {
        setError(body.message ?? 'Upload failed');
        return;
      }
      if (fileRef.current) fileRef.current.value = '';
      router.refresh();
    } catch {
      setError('Could not upload the file.');
    } finally {
      setBusy(false);
    }
  }

  async function decide(versionId: string, decision: 'APPROVED' | 'REVISION_REQUESTED') {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/creative/decide', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ versionId, decision, comments: comments || undefined }),
      });
      const body = await res.json();
      if (!res.ok) {
        setError(body.message ?? 'Could not record the decision');
        return;
      }
      setComments('');
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-6 space-y-8">
      {canUpload && !hasLocked ? (
        <section aria-labelledby="upload-heading">
          <h2 id="upload-heading" className="text-lg font-semibold">
            Add your advertisement
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Upload the artwork to be published. Accepted: PDF, JPG, PNG, PSD, AI, MP4, MOV,
            MP3, WAV &mdash; up to {maxUploadMb} MB.
          </p>

          <form onSubmit={upload} className="mt-3 flex flex-wrap items-end gap-3">
            <div>
              <label htmlFor="creative-file" className="block text-sm font-medium">
                Artwork file
              </label>
              <input
                id="creative-file"
                ref={fileRef}
                type="file"
                accept={[ACCEPT_EXTENSIONS, ...acceptedMimeTypes].join(',')}
                aria-describedby={error ? 'creative-error' : undefined}
                className="mt-1 block w-full max-w-sm rounded border border-slate-300 px-3 py-2 text-sm file:mr-3 file:rounded file:border-0 file:bg-slate-900 file:px-3 file:py-1.5 file:text-white"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="rounded bg-slate-900 px-4 py-2 font-medium text-white disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 focus-visible:ring-offset-2"
            >
              {busy ? 'Uploading…' : 'Upload'}
            </button>
          </form>
        </section>
      ) : null}

      {hasLocked ? (
        <p role="status" className="rounded border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
          A version is approved and locked. It is the only version a Release Order may
          reference &mdash; corrections require a new booking revision.
        </p>
      ) : null}

      {error ? (
        <p id="creative-error" role="alert" className="rounded bg-red-50 px-3 py-2 text-sm text-red-800">
          {error}
        </p>
      ) : null}

      <section aria-labelledby="versions-heading">
        <h2 id="versions-heading" className="text-lg font-semibold">
          Version history{' '}
          <span className="font-normal text-slate-500">({versions.length})</span>
        </h2>

        {versions.length === 0 ? (
          <p className="mt-2 text-sm text-slate-600">
            Nothing uploaded yet. Add your artwork above to move this booking forward.
          </p>
        ) : (
          <ol className="mt-3 space-y-3">
            {versions.map((v) => (
              <li key={v.id} className="rounded-lg border border-slate-200 bg-white p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-medium">
                      v{v.versionNumber} &middot; {v.fileName}
                    </p>
                    <p className="text-xs text-slate-500">
                      {(v.fileSizeBytes / 1024).toFixed(1)} KB &middot; uploaded by{' '}
                      {v.uploadedBy.fullName} &middot;{' '}
                      {new Date(v.uploadedAt).toLocaleString('en-IN')}
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                      STATUS_STYLE[v.status] ?? 'bg-slate-100 text-slate-800'
                    }`}
                  >
                    {v.status.replace(/_/g, ' ').toLowerCase()}
                  </span>
                </div>

                <a
                  href={v.downloadUrl}
                  className="mt-2 inline-block text-sm underline underline-offset-2 hover:text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
                >
                  Download this version
                </a>

                {v.approvals.length > 0 ? (
                  <ul className="mt-3 space-y-1 border-t border-slate-100 pt-2">
                    {v.approvals.map((a, i) => (
                      <li key={i} className="text-xs text-slate-600">
                        <span className="font-medium">
                          {a.decision.replace(/_/g, ' ').toLowerCase()}
                        </span>{' '}
                        by {a.decidedBy.fullName}
                        {a.comments ? <> &mdash; &ldquo;{a.comments}&rdquo;</> : null}
                      </li>
                    ))}
                  </ul>
                ) : null}

                {canDecide && v.status !== 'LOCKED' && v.id === latest?.id ? (
                  <div className="mt-3 border-t border-slate-100 pt-3">
                    <label htmlFor={`comments-${v.id}`} className="block text-sm font-medium">
                      Comments (required when requesting a revision)
                    </label>
                    <textarea
                      id={`comments-${v.id}`}
                      value={comments}
                      onChange={(e) => setComments(e.target.value)}
                      rows={2}
                      className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
                    />
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => decide(v.id, 'APPROVED')}
                        className="rounded bg-emerald-700 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2"
                      >
                        Approve &amp; lock
                      </button>
                      <button
                        type="button"
                        disabled={busy || comments.trim().length === 0}
                        onClick={() => decide(v.id, 'REVISION_REQUESTED')}
                        className="rounded border border-slate-300 px-3 py-1.5 text-sm font-medium disabled:opacity-40 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
                      >
                        Request revision
                      </button>
                    </div>
                  </div>
                ) : null}
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
