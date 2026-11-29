import { Global, Module, OnApplicationBootstrap } from '@nestjs/common';
import type { Env } from '../config/env.js';
import { ENV, InjectEnv } from '../config/config.module.js';
import { SMS_DRIVER, WHATSAPP_DRIVER } from './channel.js';
import { LogChannelDriver, MessageOutbox } from './log.driver.js';
import { MessageQueue } from './message.queue.js';
import { MessagingService } from './messaging.service.js';
import { MetaWhatsAppDriver } from './meta-whatsapp.driver.js';
import { WhatsAppWebhookController } from './whatsapp-webhook.controller.js';

@Global()
@Module({
  controllers: [WhatsAppWebhookController],
  providers: [
    MessageOutbox,
    MessageQueue,
    {
      provide: WHATSAPP_DRIVER,
      inject: [ENV, MessageOutbox],
      useFactory: (env: Env, outbox: MessageOutbox) => {
        switch (env.WHATSAPP_DRIVER) {
          case 'log':
            return new LogChannelDriver('WHATSAPP', outbox);
          case 'meta':
            return new MetaWhatsAppDriver({
              phoneNumberId: env.WHATSAPP_PHONE_NUMBER_ID!,
              accessToken: env.WHATSAPP_ACCESS_TOKEN!,
              apiVersion: env.WHATSAPP_API_VERSION,
              language: env.WHATSAPP_TEMPLATE_LANGUAGE,
            });
        }
      },
    },
    {
      // SMS: driver وهمي بس دلوقتي. لما يتحدد مزود الرسايل، يتضاف driver هنا بنفس الـ interface
      provide: SMS_DRIVER,
      inject: [MessageOutbox],
      useFactory: (outbox: MessageOutbox) => new LogChannelDriver('SMS', outbox),
    },
    MessagingService,
  ],
  exports: [MessagingService, MessageOutbox, MessageQueue],
})
export class MessagingModule implements OnApplicationBootstrap {
  constructor(
    @InjectEnv() private readonly env: Env,
    private readonly queue: MessageQueue,
    private readonly messaging: MessagingService,
  ) {}

  onApplicationBootstrap(): void {
    if (this.env.RUN_WORKERS) {
      this.queue.startWorker((id, isFinal) => this.messaging.deliverQueued(id, isFinal));
    }
  }
}
