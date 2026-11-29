import { Global, Module } from '@nestjs/common';
import {
  AdminBranchesController,
  PublicBranchesController,
} from '../branches/branches.controller.js';
import { AdminSettingsController } from '../settings/settings.controller.js';
import { SettingsService } from '../settings/settings.service.js';
import { AdminCatalogController } from './admin-catalog.controller.js';
import { CatalogService } from './catalog.service.js';
import { PublicCatalogController } from './public-catalog.controller.js';

@Global()
@Module({
  controllers: [
    PublicCatalogController,
    PublicBranchesController,
    AdminCatalogController,
    AdminBranchesController,
    AdminSettingsController,
  ],
  providers: [CatalogService, SettingsService],
  exports: [CatalogService, SettingsService],
})
export class CatalogModule {}
