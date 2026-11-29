import { Module } from '@nestjs/common';
import { PatientController } from './patient.controller.js';

@Module({ controllers: [PatientController] })
export class PatientModule {}
