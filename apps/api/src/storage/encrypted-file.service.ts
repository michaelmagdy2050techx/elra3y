import { randomUUID } from 'node:crypto';
import { Global, Inject, Injectable, Module } from '@nestjs/common';
import type { Env } from '../config/env.js';
import { ENV, InjectEnv } from '../config/config.module.js';
import type { Prisma, StoredFile } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { decrypt, encrypt, sha256 } from './file-crypto.js';
import { OBJECT_STORAGE, S3ObjectStorage, type ObjectStorage } from './object-storage.js';

const MAX_FILE_BYTES = 20 * 1024 * 1024;

/**
 * ملفات النتايج: بتتشفر قبل ما تترفع، فحتى لو حد وصل للتخزين نفسه ميقدرش يقراها.
 * فك التشفير بيحصل في الـ API بس، بعد التحقق من الصلاحية.
 */
@Injectable()
export class EncryptedFileService {
  private readonly key: Buffer;

  constructor(
    private readonly prisma: PrismaService,
    @Inject(OBJECT_STORAGE) private readonly storage: ObjectStorage,
    @InjectEnv() env: Env,
  ) {
    this.key = Buffer.from(env.FILE_ENCRYPTION_KEY, 'base64');
  }

  async store(
    input: { data: Buffer; mime: string; prefix: string },
    tx?: Prisma.TransactionClient,
  ): Promise<StoredFile> {
    if (input.data.length === 0) throw new Error('Empty file');
    if (input.data.length > MAX_FILE_BYTES) throw new Error('File too large');
    const now = new Date();
    const key = `${input.prefix}/${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, '0')}/${randomUUID()}.enc`;
    const enc = encrypt(input.data, this.key, key);
    await this.storage.put(key, enc.ciphertext, 'application/octet-stream');
    try {
      return await (tx ?? this.prisma).storedFile.create({
        data: {
          bucket: this.storage.bucket,
          key,
          mime: input.mime,
          size: input.data.length,
          sha256: sha256(input.data),
          encIv: enc.iv.toString('base64'),
          encTag: enc.tag.toString('base64'),
          keyVersion: 1,
        },
      });
    } catch (err) {
      await this.storage.delete(key).catch(() => undefined);
      throw err;
    }
  }

  async read(fileId: string): Promise<{ file: StoredFile; data: Buffer }> {
    const file = await this.prisma.storedFile.findUniqueOrThrow({ where: { id: fileId } });
    const ciphertext = await this.storage.get(file.key);
    const data = decrypt(
      {
        ciphertext,
        iv: Buffer.from(file.encIv, 'base64'),
        tag: Buffer.from(file.encTag, 'base64'),
      },
      this.key,
      file.key,
    );
    if (sha256(data) !== file.sha256) throw new Error(`Integrity check failed for ${file.id}`);
    return { file, data };
  }

  async remove(fileId: string): Promise<void> {
    const file = await this.prisma.storedFile.findUnique({ where: { id: fileId } });
    if (!file) return;
    await this.storage.delete(file.key);
    await this.prisma.storedFile.delete({ where: { id: fileId } });
  }
}

@Global()
@Module({
  providers: [
    { provide: OBJECT_STORAGE, inject: [ENV], useFactory: (env: Env) => new S3ObjectStorage(env) },
    EncryptedFileService,
  ],
  exports: [EncryptedFileService, OBJECT_STORAGE],
})
export class StorageModule {}
