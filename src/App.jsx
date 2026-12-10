import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './auth/AuthContext';
import { ProtectedRoute, PublicOnlyRoute, SuperAdminRoute } from './auth/RouteGuards';
import { AppShell } from './components/layout/AppShell';

import { LoginPage } from './pages/auth/LoginPage';
import { SignupPage } from './pages/auth/SignupPage';
import { VerifyOtpPage } from './pages/auth/VerifyOtpPage';
import { ForgotPasswordPage } from './pages/auth/ForgotPasswordPage';
import { ResetPasswordPage } from './pages/auth/ResetPasswordPage';
import { DashboardPage } from './pages/DashboardPage';
import { ComingSoonPage, NotFoundPage } from './pages/ComingSoonPage';

import { VehicleListPage } from './pages/vehicles/VehicleListPage';
import { VehicleFormPage } from './pages/vehicles/VehicleFormPage';
import { DriverListPage } from './pages/drivers/DriverListPage';
import { DriverFormPage } from './pages/drivers/DriverFormPage';
import { BookingListPage } from './pages/bookings/BookingListPage';
import { BookingDetailPage } from './pages/bookings/BookingDetailPage';
import { CallOrderBookingPage } from './pages/callBookings/CallOrderBookingPage';
import { AdminUsersPage } from './pages/admins/AdminUsersPage';

/**
 * The router.
 *
 * Three groups, each behind its own guard:
 *   - PublicOnlyRoute: the auth forms. A signed-in admin is bounced to the
 *     dashboard, so the back button after signing in does not land on a login
 *     page they no longer need.
 *   - ProtectedRoute: everything inside the shell. Unauthenticated visitors go
 *     to /login, carrying the path they wanted so they can be returned to it.
 *   - SuperAdminRoute: Admin Users. Convenience only; the backend's
 *     requireRole middleware is what actually protects the data.
 *
 * /verify-otp and /reset-password sit in the public group but need router state
 * from the previous step. Each redirects on its own when that state is absent,
 * so they cannot be entered halfway through.
 */
export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route element={<PublicOnlyRoute />}>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/signup" element={<SignupPage />} />
            <Route path="/verify-otp" element={<VerifyOtpPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/reset-password" element={<ResetPasswordPage />} />
          </Route>

          <Route element={<ProtectedRoute />}>
            <Route element={<AppShell />}>
              <Route index element={<DashboardPage />} />

              {/*
                Vehicles. The list, the create form and the edit form, which is
                the same component as create - see VehicleFormPage for why the
                photo handling differs between the two modes.
              */}
              <Route path="vehicles" element={<VehicleListPage />} />
              <Route path="vehicles/new" element={<VehicleFormPage />} />
              <Route path="vehicles/:vehicleId" element={<VehicleFormPage />} />

              {/*
                The Driver Collection. Same three routes as vehicles, and the
                same component for create and edit - a driver record has no
                photographs, so the two modes differ only in the request.
              */}
              <Route path="drivers" element={<DriverListPage />} />
              <Route path="drivers/new" element={<DriverFormPage />} />
              <Route path="drivers/:driverId" element={<DriverFormPage />} />

              {/*
                Bookings. The list and one booking's detail page, where a driver
                is allocated - which is also what texts the customer their
                driver's name and number.
              */}
              <Route path="bookings" element={<BookingListPage />} />
              <Route path="bookings/:bookingId" element={<BookingDetailPage />} />
              <Route path="call-bookings" element={<CallOrderBookingPage />} />

              <Route
                path="customers"
                element={
                  <ComingSoonPage
                    title="Customers"
                    description="Everyone using the mobile app."
                    planned={[
                      'Last login and total bookings per customer',
                      'Block and unblock an account',
                      'Search, sorting and pagination',
                    ]}
                  />
                }
              />

              <Route
                path="activity"
                element={
                  <ComingSoonPage
                    title="Activity Logs"
                    description="How many customers use the app, and what they do."
                    planned={[
                      'Cards for registrations and active customers',
                      'Log table with action, time, IP and platform',
                      'Filters by date range, action and customer',
                      'A 30-day chart of active customers and new signups',
                    ]}
                  />
                }
              />

              {/*
                Admin Users. The guard here is a convenience - it keeps the
                page out of the nav and off the router for an ordinary admin -
                while the backend's requireSuperAdmin on /admin/users is what
                actually protects the data.
              */}
              <Route element={<SuperAdminRoute />}>
                <Route path="admins" element={<AdminUsersPage />} />
              </Route>

              <Route path="*" element={<NotFoundPage />} />
            </Route>
          </Route>

          {/* Anything else resolves inside the shell, which handles 404s. */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}
