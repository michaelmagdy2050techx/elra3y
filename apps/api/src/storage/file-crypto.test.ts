import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { decrypt, encrypt } from './file-crypto.js';

const key = randomBytes(32);
const pdf = Buffer.from('%PDF-1.7 نتيجة تحليل سرية');

describe('file encryption', () => {
  it('round-trips and hides the plaintext', () => {
    const enc = encrypt(pdf, key, 'results/a.bin');
    expect(enc.ciphertext.includes(Buffer.from('%PDF'))).toBe(false);
    expect(decrypt(enc, key, 'results/a.bin').equals(pdf)).toBe(true);
  });

  it('uses a fresh IV every time', () => {
    expect(encrypt(pdf, key, 'k').iv.equals(encrypt(pdf, key, 'k').iv)).toBe(false);
  });

  it('detects tampering', () => {
    const enc = encrypt(pdf, key, 'k');
    enc.ciphertext[0]! ^= 0xff;
    expect(() => decrypt(enc, key, 'k')).toThrow();
  });

  it('fails with the wrong key or a moved file', () => {
    const enc = encrypt(pdf, key, 'results/a.bin');
    expect(() => decrypt(enc, randomBytes(32), 'results/a.bin')).toThrow();
    expect(() => decrypt(enc, key, 'results/b.bin')).toThrow();
  });
});
