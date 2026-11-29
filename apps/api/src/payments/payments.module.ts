import { Global, Inject, Injectable, Module } from '@nestjs/common';
import type { Env } from '../config/env.js';
import { ENV } from '../config/config.module.js';
import type { Payment, Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  PAYMENT_PROVIDER,
  PayOnVisitProvider,
  type PaymentInitiation,
  type PaymentProvider,
  type PaymentRequest,
} from './payment-provider.js';

@Injectable()
export class PaymentsService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(PAYMENT_PROVIDER) private readonly provider: PaymentProvider,
  ) {}

  get method() {
    return this.provider.method;
  }

  /** بيبدأ عملية الدفع لحجز وبيسجلها في جدول Payment */
  async initiate(
    request: PaymentRequest,
    tx?: Prisma.TransactionClient,
  ): Promise<{ payment: Payment; initiation: PaymentInitiation }> {
    const initiation = await this.provider.initiate(request);
    const payment = await (tx ?? this.prisma).payment.create({
      data: {
        bookingId: request.bookingId,
        provider: this.provider.id,
        amount: request.amount,
        status: initiation.status,
        providerRef: initiation.providerRef ?? null,
      },
    });
    return { payment, initiation };
  }
}

@Global()
@Module({
  providers: [
    {
      provide: PAYMENT_PROVIDER,
      inject: [ENV],
      useFactory: (env: Env): PaymentProvider => {
        switch (env.PAYMENT_DRIVER) {
          case 'pay_on_visit':
            return new PayOnVisitProvider();
        }
      },
    },
    PaymentsService,
  ],
  exports: [PaymentsService],
})
export class PaymentsModule {}
