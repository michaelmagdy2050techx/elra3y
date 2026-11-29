import { describe, expect, it } from 'vitest';
import { PayOnVisitProvider } from './payment-provider.js';

describe('PayOnVisitProvider', () => {
  it('leaves the booking unpaid with no redirect', async () => {
    const p = new PayOnVisitProvider();
    expect(p.method).toBe('PAY_ON_VISIT');
    expect(
      await p.initiate({
        bookingId: 'b',
        bookingCode: 'RS-26-000001',
        amount: 10000,
        customerPhone: '+20',
      }),
    ).toEqual({ status: 'UNPAID' });
  });
});
