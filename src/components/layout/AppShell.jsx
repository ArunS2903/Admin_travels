import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { APP_NAME, ADMIN_ROLE_LABELS } from '../../lib/constants';
import { formatNumber, initialsOf } from '../../lib/format';
import { api, toApiError, unwrap } from '../../lib/api';
import { Logo } from './AuthLayout';
import { Button } from '../ui/Button';

/**
 * The frame around every signed-in page: a sidebar that is permanent from `lg`
 * up and a slide-over drawer below it, plus a top bar carrying the page title
 * and the account menu.
 *
 * The drawer closes on navigation. Without that, tapping a link on a phone
 * leaves the overlay covering the page you just asked for.
 */

const NAV_ITEMS = [
  { to: '/', label: 'Dashboard', icon: IconDashboard, end: true },
  { to: '/vehicles', label: 'Vehicles', icon: IconCar },
  { to: '/drivers', label: 'Drivers', icon: IconDriver },
  { to: '/bookings', label: 'Bookings', icon: IconTicket },
  { to: '/call-bookings', label: 'Call Order Booking', icon: IconPhoneBooking },
  { to: '/customers', label: 'Customers', icon: IconUsers },
  { to: '/activity', label: 'Activity Logs', icon: IconActivity },
  // Rendered only for a super_admin; the backend enforces this regardless.
  { to: '/admins', label: 'Admin Users', icon: IconShield, superAdminOnly: true },
];

export function AppShell() {
  const { admin, isSuperAdmin, logout } = useAuth();
  const location = useLocation();

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [notificationData, setNotificationData] = useState(null);
  const [notificationLoading, setNotificationLoading] = useState(true);
  const [notificationError, setNotificationError] = useState(null);

  const loadNotifications = useCallback(async () => {
    setNotificationError(null);
    try {
      const response = await api.get('/admin/dashboard/summary');
      setNotificationData(unwrap(response));
    } catch (caught) {
      setNotificationError(toApiError(caught));
    } finally {
      setNotificationLoading(false);
    }
  }, []);

  // Close the drawer whenever the route changes.
  useEffect(() => {
    setDrawerOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    loadNotifications();
    const interval = window.setInterval(loadNotifications, 60000);
    return () => window.clearInterval(interval);
  }, [loadNotifications]);

  // Escape closes the drawer, which is what a keyboard user will reach for.
  useEffect(() => {
    if (!drawerOpen) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen]);

  const items = NAV_ITEMS.filter((item) => !item.superAdminOnly || isSuperAdmin);

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await logout();
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#EEF5FF] print:bg-white">
      {/* Mobile drawer backdrop */}
      {drawerOpen ? (
        <div
          className="fixed inset-0 z-40 bg-slate-900/50 lg:hidden print:hidden"
          onClick={() => setDrawerOpen(false)}
          aria-hidden="true"
        />
      ) : null}

      <Sidebar
        items={items}
        admin={admin}
        pendingBookings={notificationData?.bookings?.pending}
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        onSignOut={handleSignOut}
        signingOut={signingOut}
      />

      <div className="lg:pl-64 print:pl-0">
        <TopBar
          onOpenDrawer={() => setDrawerOpen(true)}
          admin={admin}
          notificationData={notificationData}
          notificationLoading={notificationLoading}
          notificationError={notificationError}
          onRefreshNotifications={loadNotifications}
          onSignOut={handleSignOut}
          signingOut={signingOut}
        />

        <main className="px-4 py-6 sm:px-6 lg:px-8 lg:py-8 print:p-0">
          <div className="mx-auto max-w-7xl animate-fade-in print:max-w-none">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}

function Sidebar({ items, admin, pendingBookings, open, onClose, onSignOut, signingOut }) {
  return (
    <aside
      className={[
        'fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-brand-100 bg-gradient-to-b from-white to-[#EEF5FF] print:hidden',
        'transition-transform duration-200 lg:translate-x-0',
        open ? 'translate-x-0' : '-translate-x-full',
      ].join(' ')}
      aria-label="Main navigation"
    >
      <div className="flex h-16 shrink-0 items-center justify-between gap-2 border-b border-brand-100 bg-white/80 px-5">
        <div className="flex items-center gap-2.5">
          <Logo className="h-8 w-8" />
          <span className="text-base font-semibold tracking-tight text-slate-900">{APP_NAME}</span>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 lg:hidden"
          aria-label="Close navigation"
        >
          <svg viewBox="0 0 20 20" fill="currentColor" className="h-5 w-5" aria-hidden="true">
            <path d="M6.3 5.2 5.2 6.3 8.9 10l-3.7 3.7 1.1 1.1L10 11.1l3.7 3.7 1.1-1.1L11.1 10l3.7-3.7-1.1-1.1L10 8.9 6.3 5.2Z" />
          </svg>
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4">
        <ul className="space-y-1">
          {items.map((item) => (
            <li key={item.to}>
              <NavLink
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  [
                    'group flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition',
                    isActive
                      ? 'bg-brand-600 text-white shadow-md shadow-brand-600/20'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900',
                  ].join(' ')
                }
              >
                {({ isActive }) => (
                  <>
                    <item.icon
                      className={`h-5 w-5 shrink-0 ${
                        isActive ? 'text-white' : 'text-slate-400 group-hover:text-brand-600'
                      }`}
                    />
                    {item.label}
                    {item.to === '/bookings' && pendingBookings > 0 ? (
                      <span className="ml-auto inline-flex min-w-5 items-center justify-center rounded-full bg-red-100 px-1.5 py-0.5 text-xs font-semibold leading-none text-red-700">
                        {pendingBookings > 99 ? '99+' : formatNumber(pendingBookings)}
                      </span>
                    ) : null}
                  </>
                )}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>

      <div className="shrink-0 border-t border-brand-100 bg-white/70 p-3">
        <div className="mb-2 flex items-center gap-3 rounded-lg px-2 py-2">
          <Avatar name={admin?.name} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-slate-900">{admin?.name}</p>
            <p className="truncate text-xs text-slate-500">
              {ADMIN_ROLE_LABELS[admin?.role] || admin?.role}
            </p>
          </div>
        </div>

        <Button
          variant="ghost"
          size="sm"
          fullWidth
          onClick={onSignOut}
          loading={signingOut}
          loadingLabel="Signing out"
          className="justify-start"
        >
          <IconLogout className="h-4 w-4 text-slate-400" />
          Logout
        </Button>
      </div>
    </aside>
  );
}

function TopBar({
  onOpenDrawer,
  admin,
  notificationData,
  notificationLoading,
  notificationError,
  onRefreshNotifications,
  onSignOut,
  signingOut,
}) {
  return (
    <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-brand-100 bg-gradient-to-r from-[#DCEBFF]/95 via-white/95 to-[#EEF5FF]/95 px-4 shadow-sm backdrop-blur sm:px-6 lg:px-8 print:hidden">
      <button
        type="button"
        onClick={onOpenDrawer}
        className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 lg:hidden"
        aria-label="Open navigation"
      >
        <svg viewBox="0 0 20 20" fill="currentColor" className="h-5 w-5" aria-hidden="true">
          <path d="M3 5h14v1.5H3V5Zm0 4.25h14v1.5H3v-1.5ZM3 13.5h14V15H3v-1.5Z" />
        </svg>
      </button>

      <div className="flex-1" />

      <div className="flex items-center gap-3">
        <NotificationMenu
          data={notificationData}
          loading={notificationLoading}
          error={notificationError}
          onRefresh={onRefreshNotifications}
        />
        <div className="hidden text-right sm:block">
          <p className="text-sm font-medium leading-tight text-slate-900">{admin?.name}</p>
          <p className="text-xs leading-tight text-slate-500">{admin?.email}</p>
        </div>
        <Avatar name={admin?.name} />

        <button
          type="button"
          onClick={onSignOut}
          disabled={signingOut}
          className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 disabled:opacity-50 sm:hidden"
          aria-label="Logout"
        >
          <IconLogout className="h-5 w-5" />
        </button>
      </div>
    </header>
  );
}

function NotificationMenu({ data, loading, error, onRefresh }) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef(null);
  const buttonRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;

    const onPointerDown = (event) => {
      if (!containerRef.current?.contains(event.target)) setOpen(false);
    };
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const pendingBookings = data?.bookings?.pending || 0;
  const paymentsToVerify = data?.payments?.awaitingVerification || 0;
  const notificationCount = pendingBookings + paymentsToVerify;

  return (
    <div className="relative" ref={containerRef}>
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((isOpen) => !isOpen)}
        className="relative rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-700"
        aria-label={`Notifications: ${formatNumber(pendingBookings)} pending bookings and ${formatNumber(
          paymentsToVerify
        )} payments to verify`}
        aria-expanded={open}
        aria-controls="admin-notifications"
      >
        <IconBell className="h-5 w-5" />
        {notificationCount > 0 ? (
          <span className="absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold leading-none text-white">
            {notificationCount > 99 ? '99+' : formatNumber(notificationCount)}
          </span>
        ) : null}
      </button>

      {open ? (
        <section
          id="admin-notifications"
          className="absolute right-0 z-50 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-2xl border border-brand-100 bg-white p-4 shadow-xl"
          aria-label="Notifications"
        >
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-slate-900">Notifications</h2>
            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              className="text-xs font-semibold text-brand-700 hover:underline disabled:opacity-50"
            >
              Refresh
            </button>
          </div>

          {error ? (
            <div className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-800" role="alert">
              <p>{error.message}</p>
              <button
                type="button"
                onClick={onRefresh}
                className="mt-2 font-semibold underline underline-offset-2"
              >
                Try again
              </button>
            </div>
          ) : loading && !data ? (
            <p className="mt-3 text-sm text-slate-500">Loading notifications…</p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100">
              <li>
                <Link
                  to="/bookings?bookingStatus=Pending"
                  onClick={() => setOpen(false)}
                  className="flex items-center justify-between gap-3 py-3 text-sm hover:text-brand-700"
                >
                  <span>
                    <span className="block font-medium text-slate-800">Pending bookings</span>
                    <span className="mt-0.5 block text-xs text-slate-500">
                      Bookings waiting for attention
                    </span>
                  </span>
                  <span className="font-semibold text-amber-700">{formatNumber(pendingBookings)}</span>
                </Link>
              </li>
              <li>
                <Link
                  to="/bookings?paymentStatus=Awaiting+Verification"
                  onClick={() => setOpen(false)}
                  className="flex items-center justify-between gap-3 py-3 text-sm hover:text-brand-700"
                >
                  <span>
                    <span className="block font-medium text-slate-800">Payments to verify</span>
                    <span className="mt-0.5 block text-xs text-slate-500">
                      Customer-reported payments
                    </span>
                  </span>
                  <span className="font-semibold text-amber-700">{formatNumber(paymentsToVerify)}</span>
                </Link>
              </li>
            </ul>
          )}
        </section>
      ) : null}
    </div>
  );
}

function Avatar({ name }) {
  return (
    <span
      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-100 text-xs font-semibold text-navy ring-1 ring-brand-200"
      aria-hidden="true"
    >
      {initialsOf(name)}
    </span>
  );
}

/* --- Icons. Inline so there is no icon package to keep in step. ----------- */

function IconDashboard({ className }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M4 13h6V4H4v9Zm0 7h6v-4H4v4Zm10 0h6v-9h-6v9Zm0-16v4h6V4h-6Z"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function IconCar({ className }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M5 17h14M4.8 17l1.3-5.4A2 2 0 0 1 8 10h8a2 2 0 0 1 1.9 1.6L19.2 17M6.5 17v1.8M17.5 17v1.8"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
      <circle cx="8.3" cy="14.3" r="1" fill="currentColor" />
      <circle cx="15.7" cy="14.3" r="1" fill="currentColor" />
    </svg>
  );
}

function IconDriver({ className }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <circle cx="12" cy="8" r="3.2" stroke="currentColor" strokeWidth="1.7" />
      <path
        d="M5.5 20c0-3.2 2.9-5.2 6.5-5.2s6.5 2 6.5 5.2"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
    </svg>
  );
}

function IconTicket({ className }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M4 8.5V7a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v1.5a2 2 0 0 0 0 4V17a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-4.5a2 2 0 0 0 0-4Z"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <path d="M12 9v6" stroke="currentColor" strokeWidth="1.7" strokeDasharray="2 2" />
    </svg>
  );
}

function IconUsers({ className }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <circle cx="9" cy="8.5" r="3" stroke="currentColor" strokeWidth="1.7" />
      <path
        d="M3.5 19c0-2.8 2.5-4.5 5.5-4.5s5.5 1.7 5.5 4.5M16 6.2a2.8 2.8 0 0 1 0 5.6M17.5 14.6c1.8.5 3 1.8 3 3.4"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
    </svg>
  );
}

function IconActivity({ className }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M3.5 12.5h3l2.5-6 3.5 12 2.5-9 1.5 3h4"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function IconShield({ className }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M12 3.5l7 2.5v5c0 4.2-2.9 8-7 10-4.1-2-7-5.8-7-10V6l7-2.5Z"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <path
        d="M9.2 12.2l1.9 1.9 3.7-4"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function IconLogout({ className }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M15 8V6a1.5 1.5 0 0 0-1.5-1.5h-7A1.5 1.5 0 0 0 5 6v12a1.5 1.5 0 0 0 1.5 1.5h7A1.5 1.5 0 0 0 15 18v-2M10 12h9m0 0-2.5-2.5M19 12l-2.5 2.5"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function IconBell({ className }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9ZM10 21h4"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function IconPhoneBooking({ className }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M5.5 4.5h3l1.5 4-2 1.5a11 11 0 0 0 6 6l1.5-2 4 1.5v3a1.5 1.5 0 0 1-1.6 1.5A15.5 15.5 0 0 1 4 6.1 1.5 1.5 0 0 1 5.5 4.5Z"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M14.5 5.5h5M17 3v5"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
    </svg>
  );
}
