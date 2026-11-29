import { GetObjectCommand } from '@aws-sdk/client-s3';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { EncryptedFileService } from '../src/storage/encrypted-file.service.js';
import { OBJECT_STORAGE, S3ObjectStorage } from '../src/storage/object-storage.js';
import { createTestApp, type TestApp } from './helpers/app.js';

const PDF = Buffer.from('%PDF-1.7\nنتيجة تحليل: هيموجلوبين 13.2 g/dL\n%%EOF');

describe('Encrypted result storage (MinIO)', () => {
  let t: TestApp;
  let files: EncryptedFileService;
  let storage: S3ObjectStorage;

  beforeAll(async () => {
    t = await createTestApp();
    files = t.app.get(EncryptedFileService);
    storage = t.app.get(OBJECT_STORAGE);
  });
  beforeEach(() => t.reset());
  afterAll(() => t.close());

  it('stores the file encrypted and reads it back', async () => {
    const stored = await files.store({ data: PDF, mime: 'application/pdf', prefix: 'results' });
    expect(stored).toMatchObject({
      mime: 'application/pdf',
      size: PDF.length,
      bucket: 'alraei-results-test',
    });
    expect(stored.key).toMatch(/^results\/\d{4}\/\d{2}\/[0-9a-f-]{36}\.enc$/);

    const raw = await storage.get(stored.key);
    expect(raw.includes(Buffer.from('%PDF'))).toBe(false);
    expect(raw.includes(Buffer.from('هيموجلوبين'))).toBe(false);

    const { data } = await files.read(stored.id);
    expect(data.equals(PDF)).toBe(true);
  });

  it('detects a tampered object', async () => {
    const stored = await files.store({ data: PDF, mime: 'application/pdf', prefix: 'results' });
    const raw = await storage.get(stored.key);
    raw[0]! ^= 0xff;
    await storage.put(stored.key, raw, 'application/octet-stream');
    await expect(files.read(stored.id)).rejects.toThrow();
  });

  it('keeps the bucket private (no anonymous access)', async () => {
    const stored = await files.store({ data: PDF, mime: 'application/pdf', prefix: 'results' });
    const url = `${t.env.S3_ENDPOINT}/${t.env.S3_BUCKET}/${stored.key}`;
    const res = await fetch(url);
    expect(res.status).toBe(403);
  });

  it('removes the object and its record', async () => {
    const stored = await files.store({ data: PDF, mime: 'application/pdf', prefix: 'results' });
    await files.remove(stored.id);
    expect(await t.prisma.storedFile.count()).toBe(0);
    await expect(
      storage.client.send(new GetObjectCommand({ Bucket: storage.bucket, Key: stored.key })),
    ).rejects.toThrow();
  });
});
