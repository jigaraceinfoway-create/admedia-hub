/**
 * Upload size limits — one source of truth.
 *
 * Every layer that needs a ceiling derives it from MAX_UPLOAD_MB rather than
 * carrying its own number. Four independent limits is how you end up with a
 * UI that promises 25 MB, a validator that allows 30, and a body parser that
 * rejects at 100 kB.
 *
 * Read at module load because class-validator decorators are evaluated when the
 * DTO class is defined, which is before any DI container exists.
 */

const DEFAULT_MAX_UPLOAD_MB = 25;

function readMaxUploadMb(): number {
  const raw = Number(process.env.MAX_UPLOAD_MB);
  return Number.isFinite(raw) && raw > 0 ? raw : DEFAULT_MAX_UPLOAD_MB;
}

/** The single knob. Everything below is derived from it. */
export const MAX_UPLOAD_MB = readMaxUploadMb();

/** Authoritative byte ceiling, enforced on the decoded file in StorageService. */
export const MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024;

/**
 * Base64 inflates by 4/3 and pads to a multiple of 4, so the encoded string is
 * longer than the file. This is the DTO's guard: it rejects an oversized
 * payload before we spend memory decoding it.
 */
export const MAX_BASE64_CHARS = Math.ceil(MAX_UPLOAD_BYTES / 3) * 4;

/**
 * Express body limit. Must exceed MAX_BASE64_CHARS, because the JSON envelope
 * (field names, quoting, other properties) adds overhead on top of the payload.
 * A small fixed margin covers it without inviting genuinely huge bodies.
 */
export const BODY_LIMIT_BYTES = MAX_BASE64_CHARS + 1024 * 1024;
export const BODY_LIMIT = `${Math.ceil(BODY_LIMIT_BYTES / (1024 * 1024))}mb`;

/** Shape returned to clients so the UI shows the same number the server enforces. */
export interface UploadLimits {
  readonly maxUploadMb: number;
  readonly maxUploadBytes: number;
  readonly acceptedMimeTypes: readonly string[];
}
