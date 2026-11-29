import { Body, Controller, Get, Param, Patch } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  messageTemplateUpdateSchema,
  settingsPatchSchema,
  type SettingsPatch,
} from '@alraei/shared';
import type { AuthenticatedStaff } from '../auth/auth.types.js';
import { CurrentStaff, Roles } from '../auth/guards.js';
import { AppError } from '../common/app-error.js';
import { Meta, type RequestMeta } from '../common/request-meta.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { DEFAULT_TEMPLATES, type TemplateKey } from '../messaging/default-templates.js';
import { SettingsService } from './settings.service.js';

@ApiTags('admin: settings')
@Controller('admin')
@Roles('ADMIN')
export class AdminSettingsController {
  constructor(private readonly settings: SettingsService) {}

  @Get('settings')
  getAll() {
    return this.settings.getAll();
  }

  @Patch('settings')
  update(
    @Body(new ZodPipe(settingsPatchSchema)) body: SettingsPatch,
    @CurrentStaff() staff: AuthenticatedStaff,
    @Meta() meta: RequestMeta,
  ) {
    return this.settings.update(body, staff.staffId, meta);
  }

  @Get('message-templates')
  templates() {
    return this.settings.listTemplates();
  }

  @Patch('message-templates/:key')
  updateTemplate(
    @Param('key') key: string,
    @Body(new ZodPipe(messageTemplateUpdateSchema))
    body: { body: string; providerTemplateName?: string | null },
    @CurrentStaff() staff: AuthenticatedStaff,
    @Meta() meta: RequestMeta,
  ) {
    if (!DEFAULT_TEMPLATES.some((t) => t.key === key)) throw AppError.notFound();
    return this.settings.updateTemplate(key as TemplateKey, body, staff.staffId, meta);
  }
}
