import { Global, Module } from '@nestjs/common';
import {
  AdminResultsController,
  PatientResultsController,
  PublicResultsController,
} from './results.controller.js';
import { ResultsService } from './results.service.js';

@Global()
@Module({
  controllers: [AdminResultsController, PatientResultsController, PublicResultsController],
  providers: [ResultsService],
  exports: [ResultsService],
})
export class ResultsModule {}
