import { Global, Module } from '@nestjs/common';
import { AvailabilityService } from './availability.service.js';
import { BookingNotificationsService } from './booking-notifications.service.js';
import { PatientBookingsController, PublicBookingController } from './bookings.controller.js';
import { BookingsService } from './bookings.service.js';
import { PricingService } from './pricing.service.js';

@Global()
@Module({
  controllers: [PublicBookingController, PatientBookingsController],
  providers: [AvailabilityService, PricingService, BookingNotificationsService, BookingsService],
  exports: [AvailabilityService, PricingService, BookingNotificationsService, BookingsService],
})
export class BookingsModule {}
