import { Global, Module } from '@nestjs/common';
import type { Env } from '../config/env.js';
import { ENV } from '../config/config.module.js';
import { SMS_DRIVER, WHATSAPP_DRIVER } from './channel.js';
import { LogChannelDriver, MessageOutbox } from './log.driver.js';
import { MessagingService } from './messaging.service.js';

@Global()
@Module({
  providers: [
    MessageOutbox,
    {
      provide: WHATSAPP_DRIVER,
      inject: [ENV, MessageOutbox],
      useFactory: (env: Env, outbox: MessageOutbox) => {
        switch (env.WHATSAPP_DRIVER) {
          case 'log':
            return new LogChannelDriver('WHATSAPP', outbox);
          case 'meta':
            // WhatsApp Cloud API: الخطوة 4
            throw new Error('WHATSAPP_DRIVER=meta is not implemented yet');
        }
      },
    },
    {
      provide: SMS_DRIVER,
      inject: [MessageOutbox],
      useFactory: (outbox: MessageOutbox) => new LogChannelDriver('SMS', outbox),
    },
    MessagingService,
  ],
  exports: [MessagingService, MessageOutbox],
})
export class MessagingModule {}
