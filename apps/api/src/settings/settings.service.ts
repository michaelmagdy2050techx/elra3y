import { Injectable } from '@nestjs/common';
import {
  PUBLIC_SETTING_KEYS,
  SETTING_KEYS,
  SETTINGS,
  type SettingKey,
  type SettingsPatch,
  type SettingsValues,
} from '@alraei/shared';
import { AuditService } from '../audit/audit.service.js';
import type { RequestMeta } from '../common/request-meta.js';
import type { Prisma } from '../generated/prisma/client.js';
import { DEFAULT_TEMPLATES, type TemplateKey } from '../messaging/default-templates.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class SettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** كل الإعدادات، والقيمة الافتراضية لأي إعداد متخزنش أو قيمته المتخزنة مش صالحة */
  async getAll(): Promise<SettingsValues> {
    const rows = await this.prisma.setting.findMany({ where: { key: { in: SETTING_KEYS } } });
    const stored = new Map(rows.map((r) => [r.key, r.value]));
    const out: Record<string, unknown> = {};
    for (const key of SETTING_KEYS) {
      const parsed = SETTINGS[key].schema.safeParse(stored.get(key));
      out[key] = parsed.success ? parsed.data : SETTINGS[key].default;
    }
    return out as SettingsValues;
  }

  async get<K extends SettingKey>(key: K): Promise<SettingsValues[K]> {
    return (await this.getAll())[key];
  }

  async getPublic(): Promise<Partial<SettingsValues>> {
    const all = await this.getAll();
    return Object.fromEntries(PUBLIC_SETTING_KEYS.map((k) => [k, all[k]]));
  }

  async update(patch: SettingsPatch, staffId: string, meta: RequestMeta): Promise<SettingsValues> {
    const before = await this.getAll();
    const entries = Object.entries(patch).filter(([, v]) => v !== undefined);
    await this.prisma.$transaction(async (tx) => {
      for (const [key, value] of entries) {
        await tx.setting.upsert({
          where: { key },
          create: { key, value: value as Prisma.InputJsonValue },
          update: { value: value as Prisma.InputJsonValue },
        });
      }
      await this.audit.record(
        {
          actorType: 'STAFF',
          actorId: staffId,
          action: 'settings.update',
          entityType: 'Setting',
          meta,
          metadata: Object.fromEntries(
            entries.map(([k, v]) => [k, { from: before[k as SettingKey], to: v }]),
          ) as Prisma.InputJsonValue,
        },
        tx,
      );
    });
    return this.getAll();
  }

  async listTemplates() {
    const rows = await this.prisma.messageTemplate.findMany({ where: { locale: 'ar' } });
    return DEFAULT_TEMPLATES.map((d) => {
      const row = rows.find((r) => r.key === d.key);
      return {
        key: d.key,
        body: row?.body ?? d.body,
        providerTemplateName: row ? row.providerTemplateName : d.providerTemplateName,
        isDefault: !row,
        variables: [...d.body.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]),
      };
    });
  }

  async updateTemplate(
    key: TemplateKey,
    input: { body: string; providerTemplateName?: string | null },
    staffId: string,
    meta: RequestMeta,
  ) {
    const row = await this.prisma.messageTemplate.upsert({
      where: { key_locale: { key, locale: 'ar' } },
      create: {
        key,
        locale: 'ar',
        body: input.body,
        providerTemplateName: input.providerTemplateName ?? null,
      },
      update: {
        body: input.body,
        ...(input.providerTemplateName !== undefined
          ? { providerTemplateName: input.providerTemplateName }
          : {}),
      },
    });
    await this.audit.record({
      actorType: 'STAFF',
      actorId: staffId,
      action: 'settings.template.update',
      entityType: 'MessageTemplate',
      entityId: row.id,
      meta,
      metadata: { key },
    });
    return row;
  }
}
