import { createRootRoute, createRoute, createRouter, Outlet } from '@tanstack/react-router';
import { AppLayout } from './components/layout';
import { BookingDetailPage } from './routes/booking-detail';
import { BookingsPage } from './routes/bookings';
import { BranchesPage } from './routes/branches';
import { DataRequestsPage, TestimonialsPage } from './routes/compliance';
import { DashboardPage } from './routes/dashboard';
import { LoginPage } from './routes/login';
import { PackagesPage } from './routes/packages';
import { PatientDetailPage, PatientsPage } from './routes/patients';
import { SettingsPage } from './routes/settings';
import { StaffPage } from './routes/staff';
import { TestsPage } from './routes/tests';
import { VisitsPage } from './routes/visits';

const rootRoute = createRootRoute({ component: () => <Outlet /> });
const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/login',
  component: LoginPage,
});
const appRoute = createRoute({ getParentRoute: () => rootRoute, id: 'app', component: AppLayout });

const page = <P extends string>(path: P, component: () => React.ReactNode) =>
  createRoute({ getParentRoute: () => appRoute, path, component });

const bookingDetailRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/bookings/$id',
  component: function BookingDetail() {
    const { id } = bookingDetailRoute.useParams();
    return <BookingDetailPage key={id} id={id} />;
  },
});
const patientDetailRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/patients/$id',
  component: function PatientDetail() {
    const { id } = patientDetailRoute.useParams();
    return <PatientDetailPage key={id} id={id} />;
  },
});

const routeTree = rootRoute.addChildren([
  loginRoute,
  appRoute.addChildren([
    page('/', DashboardPage),
    page('/bookings', BookingsPage),
    bookingDetailRoute,
    page('/patients', PatientsPage),
    patientDetailRoute,
    page('/visits', VisitsPage),
    page('/tests', TestsPage),
    page('/packages', PackagesPage),
    page('/branches', BranchesPage),
    page('/staff', StaffPage),
    page('/settings', SettingsPage),
    page('/testimonials', TestimonialsPage),
    page('/data-requests', DataRequestsPage),
  ]),
]);

export const router = createRouter({ routeTree });

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
