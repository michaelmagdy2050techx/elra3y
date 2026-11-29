import { Module } from '@nestjs/common';
import {
  AdminBookingsController,
  AdminComplianceController,
  AdminDashboardController,
  AdminPatientsController,
  AdminStaffController,
  TechnicianController,
} from './admin.controller.js';
import { DashboardService } from './dashboard.service.js';
import { PatientDeletionService } from './patient-deletion.service.js';

@Module({
  controllers: [
    AdminDashboardController,
    AdminBookingsController,
    TechnicianController,
    AdminPatientsController,
    AdminComplianceController,
    AdminStaffController,
  ],
  providers: [DashboardService, PatientDeletionService],
})
export class AdminModule {}
