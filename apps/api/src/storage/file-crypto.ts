import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

export interface EncryptedPayload {
  ciphertext: Buffer;
  iv: Buffer;
  tag: Buffer;
}

/**
 * AES-256-GCM. الـ aad (مسار الملف في التخزين) بيربط الملف المشفر بمكانه:
 * لو حد نقل ملف مشفر لمسار تاني، فك التشفير بيفشل.
 */
export function encrypt(plaintext: Buffer, key: Buffer, aad: string): EncryptedPayload {
  if (key.length !== 32) throw new Error('Encryption key must be 32 bytes');
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(aad));
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  return { ciphertext, iv, tag: cipher.getAuthTag() };
}

export function decrypt(payload: EncryptedPayload, key: Buffer, aad: string): Buffer {
  const decipher = createDecipheriv('aes-256-gcm', key, payload.iv);
  decipher.setAAD(Buffer.from(aad));
  decipher.setAuthTag(payload.tag);
  return Buffer.concat([decipher.update(payload.ciphertext), decipher.final()]);
}

export const sha256 = (data: Buffer): string => createHash('sha256').update(data).digest('hex');
