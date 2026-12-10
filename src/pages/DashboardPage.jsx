import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Card, CardHeader, PageHeader, StatTile } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Badge, EmptyState, ErrorState } from '../components/ui/Feedback';
import { SectionSpinner } from '../components/ui/Spinner';
import { DashboardFilterBar } from '../components/dashboard/DashboardFilterBar';
import { ExportPrintModal } from '../components/dashboard/ExportPrintModal';
import {
  PrintableRevenueReport,
  RevenueReportSection,
} from '../components/dashboard/RevenueReportSection';
import { RevenueTrendChart } from '../components/dashboard/RevenueTrendChart';
import { api, toApiError, unwrap } from '../lib/api';
import { downloadRevenueExcel } from '../lib/excelExport';
import { formatMoney, formatNumber, formatRelative } from '../lib/format';
import { APP_NAME, BOOKING_STATUS_TONE } from '../lib/constants';
import { useAuth } from '../auth/AuthContext';

/**
 * The landing page: four headline figures, monthly/date revenue filter &
 * breakdown, Export / Print (PDF or Excel), and the newest bookings.
 *
 * Every number comes from GET /admin/dashboard/summary and
 * GET /admin/dashboard/report, which aggregate in MongoDB. Nothing is summed in
 * the browser, so the cards, breakdown tables, and exports always agree.
 */
export function DashboardPage() {
  const { admin } = useAuth();
  const [params, setParams] = useSearchParams();

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [exportOpen, setExportOpen] = useState(false);
  const [exportBusy, setExportBusy] = useState(null);
  const [exportError, setExportError] = useState(null);
  const [printReport, setPrintReport] = useState(null);

  const filter = useMemo(() => {
    const rawMode = params.get('mode');
    const month = params.get('month') || '';
    const from = params.get('from') || '';
    const to = params.get('to') || '';
    const mode =
      rawMode === 'monthly' || rawMode === 'date' || rawMode === 'all'
        ? rawMode
        : month
          ? 'monthly'
          : from || to
            ? 'date'
            : 'all';
    return { mode, month, from, to };
  }, [params]);

  const dateRangeInvalid =
    filter.mode === 'date' && Boolean(filter.from && filter.to && filter.from > filter.to);

  const buildFilterQueryString = useCallback(() => {
    const qs = new URLSearchParams();
    if (filter.mode && filter.mode !== 'all') qs.set('mode', filter.mode);
    if (filter.mode === 'monthly' && filter.month) qs.set('month', filter.month);
    if (filter.mode === 'date') {
      if (filter.from) qs.set('from', filter.from);
      if (filter.to) qs.set('to', filter.to);
    }
    return qs.toString();
  }, [filter]);

  const updateFilter = useCallback(
    (patch) => {
      const next = new URLSearchParams();
      const merged = { ...filter, ...patch };
      if (merged.mode && merged.mode !== 'all') next.set('mode', merged.mode);
      if (merged.mode === 'monthly' && merged.month) next.set('month', merged.month);
      if (merged.mode === 'date') {
        if (merged.from) next.set('from', merged.from);
        if (merged.to) next.set('to', merged.to);
      }
      setParams(next, { replace: true });
    },
    [filter, setParams]
  );

  const resetFilter = useCallback(() => {
    setParams(new URLSearchParams(), { replace: true });
  }, [setParams]);

  const load = useCallback(async () => {
    if (dateRangeInvalid) return;
    setLoading(true);
    setError(null);
    try {
      const qs = buildFilterQueryString();
      const url = qs ? `/admin/dashboard/summary?${qs}` : '/admin/dashboard/summary';
      const response = await api.get(url);
      setData(unwrap(response));
    } catch (caught) {
      setError(toApiError(caught));
    } finally {
      setLoading(false);
    }
  }, [buildFilterQueryString, dateRangeInvalid]);

  useEffect(() => {
    load();
  }, [load]);

  const fetchFullReport = useCallback(async () => {
    const qs = buildFilterQueryString();
    const url = qs ? `/admin/dashboard/report?${qs}` : '/admin/dashboard/report';
    const response = await api.get(url);
    return unwrap(response);
  }, [buildFilterQueryString]);

  async function handleExportExcel() {
    setExportBusy('excel');
    setExportError(null);
    try {
      const report = await fetchFullReport();
      downloadRevenueExcel(report, { appName: APP_NAME });
      setExportOpen(false);
    } catch (caught) {
      setExportError(toApiError(caught));
    } finally {
      setExportBusy(null);
    }
  }

  async function handleExportPdf() {
    setExportBusy('pdf');
    setExportError(null);
    try {
      const report = await fetchFullReport();
      setPrintReport(report);
      setExportOpen(false);
      // Wait for React to commit the print-only report DOM before opening the print dialog.
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          window.print();
        });
      });
    } catch (caught) {
      setExportError(toApiError(caught));
    } finally {
      setExportBusy(null);
    }
  }

  const symbol = data?.revenue?.currencySymbol || '₹';
  const periodLabel = data?.filter?.label || 'All time';

  return (
    <>
      <div className="print:hidden">
        <PageHeader
          title={`Welcome back, ${admin?.name?.split(' ')[0] || 'there'}`}
          description="A live view of the same database the mobile app reads from."
          action={
            <div className="flex flex-wrap items-center gap-2.5">
              <Button variant="secondary" onClick={load} loading={loading} loadingLabel="Refreshing">
                Refresh
              </Button>
              <Button
                variant="primary"
                onClick={() => {
                  setExportError(null);
                  setExportOpen(true);
                }}
                disabled={dateRangeInvalid || loading}
              >
                <IconPrinter className="h-4 w-4" />
                Page Print
              </Button>
            </div>
          }
        />

        <DashboardFilterBar
          mode={filter.mode}
          month={filter.month}
          from={filter.from}
          to={filter.to}
          periodLabel={periodLabel}
          loading={loading}
          onChangeFilter={updateFilter}
          onReset={resetFilter}
        />

        {error ? (
          <Card padded={false}>
            <ErrorState message={error.message} onRetry={load} />
          </Card>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <StatTile
                label={filter.mode === 'all' ? 'Total revenue' : `Revenue · ${periodLabel}`}
                value={formatMoney(data?.revenue?.total, symbol)}
                hint={
                  data ? (
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      {data.revenue?.monthGrowth ? (
                        <span
                          className={`font-semibold ${
                            data.revenue.monthGrowth.direction === 'up'
                              ? 'text-emerald-600'
                              : data.revenue.monthGrowth.direction === 'down'
                                ? 'text-rose-600'
                                : 'text-slate-500'
                          }`}
                        >
                          {data.revenue.monthGrowth.direction === 'up'
                            ? `+${data.revenue.monthGrowth.percent}%`
                            : data.revenue.monthGrowth.direction === 'down'
                              ? `-${Math.abs(data.revenue.monthGrowth.percent)}%`
                              : '0%'}{' '}
                          this month
                        </span>
                      ) : null}
                      <span>
                        {formatNumber(data.revenue.completedBookings)} completed · avg{' '}
                        {formatMoney(data.revenue.averageFare ?? 0, symbol)}
                      </span>
                    </span>
                  ) : null
                }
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
                label={filter.mode === 'all' ? 'Total bookings' : `Bookings · ${periodLabel}`}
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
                <RevenueTrendChart
                  initialTrend={data.revenueTrend}
                  filter={filter}
                  currencySymbol={symbol}
                />

                <RevenueReportSection data={data} />

                {/*
                  Each card is guarded on its own slice rather than on `data`:
                  these sections were added after the first release, so a response
                  from an older backend is missing them and would otherwise take
                  the whole dashboard down with it.
                */}
                {data.customers ? <CustomerBreakdown customers={data.customers} /> : null}
                {data.vehicles ? <FleetBreakdown vehicles={data.vehicles} /> : null}
                {data.drivers ? <DriverBreakdown drivers={data.drivers} /> : null}
                <BookingBreakdown bookings={data.bookings} periodLabel={periodLabel} />
              </>
            ) : null}

            <Card className="mt-6" padded={false}>
              <div className="p-5 sm:p-6">
                <CardHeader
                  title="Recent bookings"
                  description={
                    filter.mode === 'all'
                      ? 'The eight newest, whatever their status.'
                      : `Up to eight newest bookings in ${periodLabel}.`
                  }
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
                  title={filter.mode === 'all' ? 'No bookings yet' : 'No bookings in this period'}
                  description={
                    filter.mode === 'all'
                      ? 'Once a customer books a ride in the mobile app it will appear here.'
                      : 'Try choosing a different month or date range.'
                  }
                />
              )}
            </Card>
          </>
        )}
      </div>

      <ExportPrintModal
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        onSelectPdf={handleExportPdf}
        onSelectExcel={handleExportExcel}
        busyFormat={exportBusy}
        error={exportError}
        periodLabel={periodLabel}
      />

      <PrintableRevenueReport
        report={printReport}
        fallbackSummary={data}
        adminName={admin?.name}
      />
    </>
  );
}

function IconPrinter({ className }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M7 8V4h10v4M7 17H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <rect
        x="7"
        y="14"
        width="10"
        height="6"
        rx="1"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * Customers, split into the three questions the single "Customers" number
 * used to blur together: how many accounts exist, how many have ever been
 * used, and how many are being used now.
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
function BookingBreakdown({ bookings, periodLabel }) {
  const items = [
    { label: 'Pending', value: bookings.pending, tone: 'amber' },
    { label: 'In progress', value: bookings.active, tone: 'brand' },
    { label: 'Completed', value: bookings.completed, tone: 'green' },
    { label: 'Cancelled', value: bookings.cancelled, tone: 'red' },
  ];

  return (
    <Card className="mt-4">
      <CardHeader
        title="Booking status"
        description={
          periodLabel === 'All time'
            ? 'Across every booking in the database.'
            : `Bookings created in ${periodLabel}.`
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

function RecentBookingsTable({ bookings }) {
  return (
    <div className="overflow-x-auto">
      <table className="admin-table min-w-full divide-y divide-slate-200 text-sm">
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
