import type { PaymentMethod, PaymentStatus } from '../generated/prisma/client.js';

export interface PaymentRequest {
  bookingId: string;
  bookingCode: string;
  /** بالقرش */
  amount: number;
  customerPhone: string;
}

export interface PaymentInitiation {
  status: PaymentStatus;
  /** صفحة الدفع عند المزود (للدفع أونلاين) */
  redirectUrl?: string;
  providerRef?: string;
}

/**
 * أي طريقة دفع لازم تطبّق الـ interface ده.
 * المرحلة الأولى: الدفع عند الزيارة بس. Paymob وفوري وإنستاباي يتضافوا في المرحلة التانية بنفس الشكل.
 */
export interface PaymentProvider {
  readonly id: string;
  readonly method: PaymentMethod;
  initiate(request: PaymentRequest): Promise<PaymentInitiation>;
}

export const PAYMENT_PROVIDER = Symbol('PAYMENT_PROVIDER');

/** الدفع كاش أو بالكارت في الفرع أو مع الفني. الحجز بيتسجل "لسه متدفعش". */
export class PayOnVisitProvider implements PaymentProvider {
  readonly id = 'pay_on_visit';
  readonly method = 'PAY_ON_VISIT' as const;

  async initiate(_request: PaymentRequest): Promise<PaymentInitiation> {
    return { status: 'UNPAID' };
  }
}
