import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Card, CardHeader, PageHeader, StatTile } from '../components/ui/Card';
import { Badge, EmptyState, ErrorState } from '../components/ui/Feedback';
import { SectionSpinner } from '../components/ui/Spinner';
import { api, toApiError, unwrap } from '../lib/api';
import { formatMoney, formatNumber, formatRelative } from '../lib/format';
import { BOOKING_STATUS_TONE } from '../lib/constants';
import { useAuth } from '../auth/AuthContext';

/**
 * The landing page: four headline figures and the newest bookings.
 *
 * Every number comes from GET /admin/dashboard/summary, which aggregates it in
 * MongoDB. Nothing is computed here - in particular revenue is not summed in
 * the browser, so the panel and any report built on the API agree.
 */
export function DashboardPage() {
  const { admin } = useAuth();

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await api.get('/admin/dashboard/summary');
      setData(unwrap(response));
    } catch (caught) {
      setError(toApiError(caught));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const symbol = data?.revenue?.currencySymbol || '₹';

  return (
    <>
      <PageHeader
        title={`Welcome back, ${admin?.name?.split(' ')[0] || 'there'}`}
        description="A live view of the same database the mobile app reads from."
      />

      {error ? (
        <Card padded={false}>
          <ErrorState message={error.message} onRetry={load} />
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatTile
              label="Total revenue"
              value={formatMoney(data?.revenue?.total, symbol)}
              hint={data ? data.revenue.basis : null}
              tone="green"
              loading={loading}
              icon={
                <svg viewBox="0 0 24 24" fill="none" className="h-5 w-5" aria-hidden="true">
                  <path
                    d="M12 4v16m4-12.5c0-1.4-1.8-2.5-4-2.5s-4 1.1-4 2.5S9.8 10 12 10s4 1.1 4 2.5S14.2 15 12 15s-4-1.1-4-2.5"
                    stroke="currentColor"
                    strokeWidth="1.7"
                    strokeLinecap="round"
                  />
                </svg>
              }
            />

            <StatTile
              label="Total bookings"
              value={formatNumber(data?.bookings?.total)}
              hint={
                data
                  ? `${formatNumber(data.bookings.pending)} pending · ${formatNumber(
                      data.bookings.today
                    )} today`
                  : null
              }
              tone="brand"
              loading={loading}
              icon={
                <svg viewBox="0 0 24 24" fill="none" className="h-5 w-5" aria-hidden="true">
                  <path
                    d="M4 8.5V7a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v1.5a2 2 0 0 0 0 4V17a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-4.5a2 2 0 0 0 0-4Z"
                    stroke="currentColor"
                    strokeWidth="1.7"
                    strokeLinejoin="round"
                  />
                </svg>
              }
            />

            {/*
              The headline fleet figure is how many vehicles are free, not how
              many exist: "4 of 11 available" is what an operator taking a call
              needs, and the total alone answers nothing.
            */}
            <StatTile
              label="Available vehicles"
              value={formatNumber(data?.vehicles?.available)}
              hint={data ? `of ${formatNumber(data.vehicles.total)} in the fleet` : null}
              tone="amber"
              loading={loading}
              icon={
                <svg viewBox="0 0 24 24" fill="none" className="h-5 w-5" aria-hidden="true">
                  <path
                    d="M5 17h14M4.8 17l1.3-5.4A2 2 0 0 1 8 10h8a2 2 0 0 1 1.9 1.6L19.2 17"
                    stroke="currentColor"
                    strokeWidth="1.7"
                    strokeLinecap="round"
                  />
                </svg>
              }
            />

            <StatTile
              label="Customers signed in"
              value={formatNumber(data?.customers?.everLoggedIn ?? data?.customers?.total)}
              hint={
                data
                  ? `of ${formatNumber(data.customers.total)} registered · ${formatNumber(
                      data.customers.loggedInToday ?? 0
                    )} today`
                  : null
              }
              tone="slate"
              loading={loading}
              icon={
                <svg viewBox="0 0 24 24" fill="none" className="h-5 w-5" aria-hidden="true">
                  <circle cx="9" cy="8.5" r="3" stroke="currentColor" strokeWidth="1.7" />
                  <path
                    d="M3.5 19c0-2.8 2.5-4.5 5.5-4.5s5.5 1.7 5.5 4.5"
                    stroke="currentColor"
                    strokeWidth="1.7"
                    strokeLinecap="round"
                  />
                </svg>
              }
            />
          </div>

          {data && !loading ? (
            <>
              {/*
                Each card is guarded on its own slice rather than on `data`:
                these sections were added after the first release, so a response
                from an older backend is missing them and would otherwise take
                the whole dashboard down with it.
              */}
              {data.customers ? <CustomerBreakdown customers={data.customers} /> : null}
              {data.vehicles ? <FleetBreakdown vehicles={data.vehicles} /> : null}
              {data.drivers ? <DriverBreakdown drivers={data.drivers} /> : null}
              <BookingBreakdown bookings={data.bookings} />
            </>
          ) : null}

          <Card className="mt-6" padded={false}>
            <div className="p-5 sm:p-6">
              <CardHeader
                title="Recent bookings"
                description="The eight newest, whatever their status."
                action={
                  <Link
                    to="/bookings"
                    className="text-sm font-semibold text-brand-700 underline-offset-2 hover:underline"
                  >
                    View all
                  </Link>
                }
              />
            </div>

            {loading ? (
              <SectionSpinner label="Loading bookings" />
            ) : data?.recentBookings?.length ? (
              <RecentBookingsTable bookings={data.recentBookings} />
            ) : (
              <EmptyState
                title="No bookings yet"
                description="Once a customer books a ride in the mobile app it will appear here."
              />
            )}
          </Card>
        </>
      )}
    </>
  );
}

/**
 * Customers, split into the three questions the single "Customers" number
 * used to blur together: how many accounts exist, how many have ever been
 * used, and how many are being used now.
 *
 * The gaps between them are the interesting part. Registered minus signed in
 * is the drop-off between creating an account and getting into it - the
 * number that moves when sign-in breaks. Signed in minus active in the last
 * 30 days is churn.
 *
 * "Total sign-ins" counts sessions, not people: one customer on three devices
 * is three. It is labelled so, because read as a headcount it is wrong by a
 * factor that grows over time.
 */
function CustomerBreakdown({ customers }) {
  const items = [
    { label: 'Registered', value: customers.total, tone: 'slate' },
    { label: 'Have signed in', value: customers.everLoggedIn ?? 0, tone: 'green' },
    { label: 'Never signed in', value: customers.neverLoggedIn ?? 0, tone: 'amber' },
    { label: 'Signed in today', value: customers.loggedInToday ?? 0, tone: 'brand' },
    { label: 'Active, last 7 days', value: customers.activeLast7Days ?? 0, tone: 'blue' },
    { label: 'Active, last 30 days', value: customers.activeLast30Days ?? 0, tone: 'blue' },
  ];

  return (
    <Card className="mt-4">
      <CardHeader
        title="Customer sign-ins"
        description={`${formatNumber(customers.totalLogins ?? 0)} sign-in${
          (customers.totalLogins ?? 0) === 1 ? '' : 's'
        } in total. "Active" means signed in within the last 30 days; a customer on two devices counts once here and twice in the total.`}
      />
      <dl className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
        {items.map((item) => (
          <div key={item.label}>
            <dt className="flex items-center gap-2">
              <Badge tone={item.tone}>{item.label}</Badge>
            </dt>
            <dd className="mt-2 text-xl font-semibold text-slate-900">
              {formatNumber(item.value)}
            </dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}

/**
 * The fleet by availability, so the "available vehicles" tile above can be
 * read against the rest of the fleet rather than in isolation.
 *
 * `availableInApp` is called out separately because the two numbers diverge
 * for a reason an operator needs to see: a vehicle marked available but hidden
 * from the customer app counts in the first figure and not the second, and
 * without the distinction the smaller number looks like a miscount.
 */
function FleetBreakdown({ vehicles }) {
  const items = [
    { label: 'Available', value: vehicles.available, tone: 'green' },
    { label: 'Booked', value: vehicles.booked, tone: 'blue' },
    { label: 'Under maintenance', value: vehicles.underMaintenance, tone: 'amber' },
    { label: 'Hidden from app', value: vehicles.hiddenFromApp, tone: 'slate' },
  ];

  return (
    <Card className="mt-4">
      <CardHeader
        title="Fleet availability"
        description={`${formatNumber(vehicles.total)} vehicle${
          vehicles.total === 1 ? '' : 's'
        } in total, across ${formatNumber(vehicles.activeCategories)} bookable categor${
          vehicles.activeCategories === 1 ? 'y' : 'ies'
        }.`}
        action={
          <Link
            to="/vehicles"
            className="text-sm font-semibold text-brand-700 underline-offset-2 hover:underline"
          >
            Manage vehicles
          </Link>
        }
      />
      <dl className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
        {items.map((item) => (
          <div key={item.label}>
            <dt className="flex items-center gap-2">
              <Badge tone={item.tone}>{item.label}</Badge>
            </dt>
            <dd className="mt-1.5 text-xl font-semibold text-slate-900">
              {formatNumber(item.value)}
            </dd>
          </div>
        ))}
      </dl>

      <p className="mt-4 text-xs text-slate-500">
        {formatNumber(vehicles.availableInApp)} of the {formatNumber(vehicles.available)} available
        vehicle{vehicles.available === 1 ? '' : 's'} can be booked in the customer app right now.
      </p>
    </Card>
  );
}

/** The driver roster, counted the same way the fleet is. */
function DriverBreakdown({ drivers }) {
  const items = [
    { label: 'Available', value: drivers.available, tone: 'green' },
    { label: 'On trip', value: drivers.onTrip, tone: 'blue' },
    { label: 'Off duty', value: drivers.offDuty, tone: 'slate' },
    { label: 'Suspended', value: drivers.suspended, tone: 'red' },
  ];

  return (
    <Card className="mt-4">
      <CardHeader
        title="Drivers"
        description={`${formatNumber(drivers.total)} on the roster, ${formatNumber(
          drivers.withVehicle
        )} with a vehicle assigned.`}
        action={
          <Link
            to="/drivers"
            className="text-sm font-semibold text-brand-700 underline-offset-2 hover:underline"
          >
            Driver collection
          </Link>
        }
      />
      <dl className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
        {items.map((item) => (
          <div key={item.label}>
            <dt className="flex items-center gap-2">
              <Badge tone={item.tone}>{item.label}</Badge>
            </dt>
            <dd className="mt-1.5 text-xl font-semibold text-slate-900">
              {formatNumber(item.value)}
            </dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}

/** The status split, so "total bookings" is not the only thing on offer. */
function BookingBreakdown({ bookings }) {
  const items = [
    { label: 'Pending', value: bookings.pending, tone: 'amber' },
    { label: 'In progress', value: bookings.active, tone: 'brand' },
    { label: 'Completed', value: bookings.completed, tone: 'green' },
    { label: 'Cancelled', value: bookings.cancelled, tone: 'red' },
  ];

  return (
    <Card className="mt-4">
      <CardHeader title="Booking status" description="Across every booking in the database." />
      <dl className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
        {items.map((item) => (
          <div key={item.label}>
            <dt className="flex items-center gap-2">
              <Badge tone={item.tone}>{item.label}</Badge>
            </dt>
            <dd className="mt-1.5 text-xl font-semibold text-slate-900">
              {formatNumber(item.value)}
            </dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}

function RecentBookingsTable({ bookings }) {
  return (
    <div className="overflow-x-auto">
      <table className="min-w-full divide-y divide-slate-200 text-sm">
        <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
          <tr>
            <th scope="col" className="px-5 py-3 font-semibold">
              Booking
            </th>
            <th scope="col" className="px-5 py-3 font-semibold">
              Route
            </th>
            <th scope="col" className="px-5 py-3 font-semibold">
              Category
            </th>
            <th scope="col" className="px-5 py-3 text-right font-semibold">
              Fare
            </th>
            <th scope="col" className="px-5 py-3 font-semibold">
              Status
            </th>
            <th scope="col" className="px-5 py-3 font-semibold">
              Created
            </th>
          </tr>
        </thead>

        <tbody className="divide-y divide-slate-100">
          {bookings.map((booking) => (
            <tr key={booking.id} className="transition hover:bg-slate-50">
              <td className="whitespace-nowrap px-5 py-3.5 font-mono text-xs font-semibold text-slate-900">
                {booking.bookingCode}
              </td>

              <td className="max-w-xs px-5 py-3.5 text-slate-600">
                {/* The two addresses are long; truncate rather than wrap the row. */}
                <p className="truncate" title={booking.pickupAddress}>
                  {booking.pickupAddress}
                </p>
                <p className="truncate text-xs text-slate-400" title={booking.destinationAddress}>
                  to {booking.destinationAddress}
                </p>
              </td>

              <td className="whitespace-nowrap px-5 py-3.5 text-slate-600">
                {booking.vehicleTypeName}
              </td>

              <td className="whitespace-nowrap px-5 py-3.5 text-right font-semibold text-slate-900">
                {formatMoney(booking.displayFare, booking.currencySymbol)}
              </td>

              <td className="whitespace-nowrap px-5 py-3.5">
                <Badge tone={BOOKING_STATUS_TONE[booking.bookingStatus] || 'slate'}>
                  {booking.bookingStatus}
                </Badge>
              </td>

              <td className="whitespace-nowrap px-5 py-3.5 text-slate-500">
                {formatRelative(booking.createdAt)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
