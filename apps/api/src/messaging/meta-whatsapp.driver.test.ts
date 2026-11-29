import { describe, expect, it, vi } from 'vitest';
import type { OutboundMessage } from './channel.js';
import { MetaWhatsAppDriver } from './meta-whatsapp.driver.js';

const config = { phoneNumberId: '1234', accessToken: 'tok', apiVersion: 'v23.0', language: 'ar' };
const msg = (p: Partial<OutboundMessage> = {}): OutboundMessage => ({
  to: '+201012345678',
  templateKey: 'result_ready',
  providerTemplateName: 'alraei_result_ready',
  variables: { name: 'سارة', link: 'https://lab/r/abc' },
  text: '',
  ...p,
});

describe('MetaWhatsAppDriver', () => {
  it('builds a template message with named parameters and no PDF', () => {
    const payload = new MetaWhatsAppDriver(config).buildPayload(msg());
    expect(payload).toEqual({
      messaging_product: 'whatsapp',
      to: '201012345678',
      type: 'template',
      template: {
        name: 'alraei_result_ready',
        language: { code: 'ar' },
        components: [
          {
            type: 'body',
            parameters: [
              { type: 'text', parameter_name: 'name', text: 'سارة' },
              { type: 'text', parameter_name: 'link', text: 'https://lab/r/abc' },
            ],
          },
        ],
      },
    });
    expect(JSON.stringify(payload)).not.toMatch(/document|application\/pdf/);
  });

  it('puts the OTP in the body and the copy-code button', () => {
    const payload = new MetaWhatsAppDriver(config).buildPayload(
      msg({
        templateKey: 'otp',
        providerTemplateName: 'alraei_otp',
        variables: { code: '482913', minutes: '5' },
      }),
    );
    expect(payload.template.components).toEqual([
      { type: 'body', parameters: [{ type: 'text', text: '482913' }] },
      {
        type: 'button',
        sub_type: 'url',
        index: '0',
        parameters: [{ type: 'text', text: '482913' }],
      },
    ]);
  });

  it('posts to the Cloud API and returns the message id', async () => {
    const fetchFn = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ messages: [{ id: 'wamid.ABC' }] }), { status: 200 }),
      );
    const result = await new MetaWhatsAppDriver(config, fetchFn).send(msg());
    expect(result.providerMessageId).toBe('wamid.ABC');
    const [url, init] = fetchFn.mock.calls[0]!;
    expect(url).toBe('https://graph.facebook.com/v23.0/1234/messages');
    expect(init.headers.Authorization).toBe('Bearer tok');
  });

  it('throws on API errors without leaking the token', async () => {
    const fetchFn = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: { code: 131026, message: 'Message undeliverable' } }), {
        status: 400,
      }),
    );
    const err = await new MetaWhatsAppDriver(config, fetchFn).send(msg()).catch((e: Error) => e);
    expect(err).toBeInstanceOf(Error);
    expect((err as Error).message).toContain('131026');
    expect((err as Error).message).not.toContain('tok');
  });

  it('refuses templates that are not approved in Meta', () => {
    expect(() =>
      new MetaWhatsAppDriver(config).buildPayload(msg({ providerTemplateName: null })),
    ).toThrow(/No approved Meta template/);
  });
});
