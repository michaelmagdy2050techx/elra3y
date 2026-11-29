import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { Queue, Worker, type Job } from 'bullmq';
import type { Env } from '../config/env.js';
import { InjectEnv } from '../config/config.module.js';

export const MESSAGES_QUEUE = 'messages';

export interface MessageJob {
  messageLogId: string;
}

/** BullMQ مش بيقبل ":" في الـ job id */
const toJobId = (id: string): string => id.replace(/:/g, '_');

export type MessageProcessor = (messageLogId: string, isFinalAttempt: boolean) => Promise<void>;

/** طابور BullMQ للرسايل: إعادة محاولة بـ backoff، وإرسال مجدول للتذكيرات */
@Injectable()
export class MessageQueue implements OnModuleDestroy {
  private readonly logger = new Logger('MessageQueue');
  private readonly queue: Queue<MessageJob>;
  private worker: Worker<MessageJob> | null = null;

  constructor(@InjectEnv() private readonly env: Env) {
    this.queue = new Queue<MessageJob>(MESSAGES_QUEUE, {
      connection: { url: env.REDIS_URL, maxRetriesPerRequest: null },
      defaultJobOptions: {
        attempts: env.MESSAGE_MAX_ATTEMPTS,
        backoff: { type: 'exponential', delay: env.MESSAGE_RETRY_BACKOFF_MS },
        removeOnComplete: { age: 7 * 24 * 3600, count: 10_000 },
        removeOnFail: { age: 30 * 24 * 3600 },
      },
    });
  }

  async add(messageLogId: string, opts: { jobId?: string; delayMs?: number }): Promise<void> {
    await this.queue.add(
      'send',
      { messageLogId },
      { jobId: toJobId(opts.jobId ?? messageLogId), delay: opts.delayMs ?? 0 },
    );
  }

  /** بيشيل job لسه متنفذتش، وبيرجع الـ messageLogId بتاعها */
  async remove(jobId: string): Promise<string | null> {
    const job = await this.queue.getJob(toJobId(jobId));
    if (!job) return null;
    const state = await job.getState();
    if (state !== 'delayed' && state !== 'waiting' && state !== 'prioritized') return null;
    await job.remove();
    return job.data.messageLogId;
  }

  startWorker(processor: MessageProcessor): void {
    if (this.worker) return;
    this.worker = new Worker<MessageJob>(
      MESSAGES_QUEUE,
      async (job: Job<MessageJob>) => {
        const isFinal = job.attemptsMade + 1 >= (job.opts.attempts ?? 1);
        await processor(job.data.messageLogId, isFinal);
      },
      {
        connection: { url: this.env.REDIS_URL, maxRetriesPerRequest: null },
        concurrency: 5,
      },
    );
    this.worker.on('failed', (job, err) => {
      this.logger.warn(
        `Message job ${job?.id} attempt ${job?.attemptsMade} failed: ${err.message}`,
      );
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.queue.close();
  }
}
