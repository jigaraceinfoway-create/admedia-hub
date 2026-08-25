import { describe, expect, it } from 'vitest';
import { sanitizeFilename, UnsupportedFileTypeError, verifyContentType } from './magic-bytes';

const pdf = () => Buffer.from([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31]);
const png = () => Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
const jpeg = () => Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00]);
const mp4 = () =>
  Buffer.from([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x6d, 0x70, 0x34, 0x32]);
const wav = () => Buffer.from([0x52, 0x49, 0x46, 0x46, 0x24, 0x00]);

describe('magic-byte content verification (§5.4)', () => {
  it.each([
    ['PDF', pdf(), 'application/pdf'],
    ['PNG', png(), 'image/png'],
    ['JPEG', jpeg(), 'image/jpeg'],
    ['MP4', mp4(), 'video/mp4'],
    ['WAV', wav(), 'audio/wav'],
  ])('accepts a genuine %s', (_label, buffer, mime) => {
    expect(verifyContentType(buffer, mime)).toBe(mime);
  });

  it('rejects a file whose content disagrees with its declared type', () => {
    // The classic upload bypass: content renamed and mislabelled as an image.
    expect(() => verifyContentType(pdf(), 'image/png')).toThrow(UnsupportedFileTypeError);
    expect(() => verifyContentType(pdf(), 'image/png')).toThrow(/content is PDF/);
  });

  it('rejects content matching no known signature, whatever it claims to be', () => {
    const shell = Buffer.from('<?php system($_GET["c"]); ?>', 'utf8');
    expect(() => verifyContentType(shell, 'image/png')).toThrow(
      /does not match any accepted format/,
    );
  });

  it('rejects an empty file', () => {
    expect(() => verifyContentType(Buffer.alloc(0), 'application/pdf')).toThrow(/empty/);
  });

  it('rejects a truncated file too short to carry its signature', () => {
    expect(() => verifyContentType(Buffer.from([0x89, 0x50]), 'image/png')).toThrow(
      UnsupportedFileTypeError,
    );
  });

  it('treats MP4 and MOV as interchangeable at signature depth', () => {
    // Both are ISO-BMFF; separating them needs brand parsing we deliberately
    // do not attempt, so the declared type wins when it is plausible.
    expect(verifyContentType(mp4(), 'video/quicktime')).toBe('video/quicktime');
    expect(verifyContentType(mp4(), 'video/mp4')).toBe('video/mp4');
  });
});

describe('filename sanitization (§5.4)', () => {
  it.each([
    ['../../etc/passwd', 'passwd'],
    ['..\\..\\windows\\system32\\cmd.exe', 'cmd.exe'],
    ['/absolute/path/logo.png', 'logo.png'],
    ['normal-file_v2.pdf', 'normal-file_v2.pdf'],
  ])('strips path traversal from %s', (raw, expected) => {
    expect(sanitizeFilename(raw)).toBe(expected);
  });

  it('removes control characters that could forge a downstream header line', () => {
    const smuggled = `logo${String.fromCharCode(13)}${String.fromCharCode(10)}X-Evil: 1.png`;
    const cleaned = sanitizeFilename(smuggled);
    expect(cleaned).not.toContain(String.fromCharCode(13));
    expect(cleaned).not.toContain(String.fromCharCode(10));
  });

  it('does not produce a dotfile', () => {
    expect(sanitizeFilename('...hidden')).toBe('hidden');
  });

  it('never returns an empty name', () => {
    expect(sanitizeFilename('///')).toBe('file');
    expect(sanitizeFilename('')).toBe('file');
  });

  it('caps the length', () => {
    expect(sanitizeFilename('a'.repeat(500)).length).toBeLessThanOrEqual(180);
  });
});
