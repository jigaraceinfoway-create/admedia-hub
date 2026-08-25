/**
 * Content-type verification by magic bytes (AGENTS.md §5.4).
 *
 * The declared MIME type and the filename extension are both attacker-supplied.
 * A PHP shell named `logo.png` sent with `Content-Type: image/png` passes every
 * check that trusts either one, so the only honest check is reading the file's
 * own leading bytes.
 */

export class UnsupportedFileTypeError extends Error {
  constructor(reason: string) {
    super(`Unsupported file: ${reason}`);
    this.name = 'UnsupportedFileTypeError';
  }
}

interface Signature {
  readonly mime: string;
  readonly label: string;
  /** Byte sequence at `offset`. `null` matches any byte (wildcard). */
  readonly magic: readonly (number | null)[];
  readonly offset: number;
}

/** Formats FR-CRE-01 accepts, plus the proof formats FR-POP-01 needs. */
const SIGNATURES: readonly Signature[] = [
  { mime: 'application/pdf', label: 'PDF', magic: [0x25, 0x50, 0x44, 0x46], offset: 0 },
  { mime: 'image/jpeg', label: 'JPEG', magic: [0xff, 0xd8, 0xff], offset: 0 },
  {
    mime: 'image/png',
    label: 'PNG',
    magic: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
    offset: 0,
  },
  { mime: 'image/vnd.adobe.photoshop', label: 'PSD', magic: [0x38, 0x42, 0x50, 0x53], offset: 0 },
  { mime: 'application/postscript', label: 'AI/EPS', magic: [0x25, 0x21, 0x50, 0x53], offset: 0 },
  // MP4 / MOV share the ISO-BMFF "ftyp" box at offset 4; only the brand differs.
  { mime: 'video/mp4', label: 'MP4', magic: [0x66, 0x74, 0x79, 0x70], offset: 4 },
  { mime: 'video/quicktime', label: 'MOV', magic: [0x66, 0x74, 0x79, 0x70], offset: 4 },
  { mime: 'audio/mpeg', label: 'MP3 (ID3)', magic: [0x49, 0x44, 0x33], offset: 0 },
  { mime: 'audio/mpeg', label: 'MP3 (frame)', magic: [0xff, null], offset: 0 },
  { mime: 'audio/wav', label: 'WAV', magic: [0x52, 0x49, 0x46, 0x46], offset: 0 },
];

function matches(buffer: Buffer, sig: Signature): boolean {
  if (buffer.length < sig.offset + sig.magic.length) return false;
  return sig.magic.every((byte, i) => byte === null || buffer[sig.offset + i] === byte);
}

/**
 * Determine the real content type and confirm it agrees with what the caller
 * claimed. Returns the detected MIME type.
 */
export function verifyContentType(buffer: Buffer, declaredMime: string): string {
  if (buffer.length === 0) throw new UnsupportedFileTypeError('file is empty');

  const detected = SIGNATURES.filter((sig) => matches(buffer, sig));
  if (detected.length === 0) {
    throw new UnsupportedFileTypeError(
      'content does not match any accepted format (PDF, JPEG, PNG, PSD, AI/EPS, MP4, MOV, MP3, WAV)',
    );
  }

  // MP4 and MOV are indistinguishable at this depth, so accept the declared
  // type when it is among the candidates; otherwise report what it really is.
  const agreed = detected.find((sig) => sig.mime === declaredMime);
  if (agreed) return agreed.mime;

  throw new UnsupportedFileTypeError(
    `declared "${declaredMime}" but the content is ${detected[0]!.label}`,
  );
}

/**
 * Strip anything that could escape the intended object key or confuse a
 * downstream consumer: directory traversal, separators, control characters,
 * leading dots.
 */
export function sanitizeFilename(raw: string): string {
  const base = raw.split(/[/\\]/).pop() ?? 'file';
  const cleaned = base
    // Control characters first: a CR/LF smuggled into a filename can forge a
    // header line wherever this name is later echoed.
    // eslint-disable-next-line no-control-regex
    .replace(/[\x00-\x1f\x7f]/g, '')
    .replace(/[^A-Za-z0-9._-]/g, '_')
    .replace(/^\.+/, '')
    .slice(0, 180);
  return cleaned.length > 0 ? cleaned : 'file';
}
