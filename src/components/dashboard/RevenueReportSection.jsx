import { useEffect, useState } from 'react';
import { Card, CardHeader } from '../ui/Card';
import { Badge, EmptyState } from '../ui/Feedback';
import { formatDateTime, formatMoney, formatNumber } from '../../lib/format';
import { APP_NAME, BOOKING_STATUS_TONE } from '../../lib/constants';

/**
 * Interactive revenue report breakdown card shown on the Dashboard.
 */
export function RevenueReportSection({ data }) {
  const filterMode = data?.filter?.mode || 'all';
  const periodLabel = data?.filter?.label || 'All time';
  const breakdown = data?.reportBreakdown || {};
  const symbol = data?.revenue?.currencySymbol || '₹';

  // Monthly view makes the most sense for All time; Daily view is most useful
  // inside a specific month or date range.
  const [granularity, setGranularity] = useState(filterMode === 'all' ? 'monthly' : 'daily');

  useEffect(() => {
    setGranularity(filterMode === 'all' ? 'monthly' : 'daily');
  }, [filterMode]);

  const rows = granularity === 'monthly' ? breakdown.monthly || [] : breakdown.daily || [];
  const totals = rows.reduce(
    (acc, row) => ({
      totalBookings: acc.totalBookings + (row.totalBookings || 0),
      completedBookings: acc.completedBookings + (row.completedBookings || 0),
      cancelledBookings: acc.cancelledBookings + (row.cancelledBookings || 0),
      revenue: acc.revenue + (row.revenue || 0),
      collected: acc.collected + (row.collected || 0),
    }),
    { totalBookings: 0, completedBookings: 0, cancelledBookings: 0, revenue: 0, collected: 0 }
  );

  const byPaymentMethod = breakdown.byPaymentMethod || [];
  const byVehicleType = breakdown.byVehicleType || [];

  return (
    <div className="mt-6 space-y-4 print:hidden">
      <Card padded={false}>
        <div className="border-b border-slate-100 p-5 sm:p-6">
          <CardHeader
            title="Revenue report"
            description={`Completed bookings revenue and payment collection for ${periodLabel}.`}
            action={
              <div className="flex flex-wrap items-center gap-2">
                <div
                  className="inline-flex rounded-lg bg-slate-100 p-0.5 ring-1 ring-slate-200/80"
                  role="group"
                  aria-label="Breakdown granularity"
                >
                  <button
                    type="button"
                    onClick={() => setGranularity('monthly')}
                    className={`rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                      granularity === 'monthly'
                        ? 'bg-brand-600 text-white shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Monthly
                  </button>
                  <button
                    type="button"
                    onClick={() => setGranularity('daily')}
                    className={`rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                      granularity === 'daily'
                        ? 'bg-brand-600 text-white shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Daily
                  </button>
                </div>
              </div>
            }
          />

          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <MiniMetric
              label="Period revenue"
              value={formatMoney(data?.revenue?.total, symbol)}
              tone="text-green-700"
            />
            <MiniMetric
              label="Completed trips"
              value={formatNumber(data?.revenue?.completedBookings)}
            />
            <MiniMetric
              label="Average fare"
              value={formatMoney(data?.revenue?.averageFare ?? 0, symbol)}
            />
            <MiniMetric
              label="Collected (verified)"
              value={formatMoney(data?.payments?.collected ?? 0, symbol)}
            />
          </div>
        </div>

        {rows.length ? (
          <div className="overflow-x-auto">
            <table className="admin-table min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th scope="col" className="px-5 py-3 font-semibold">
                    {granularity === 'monthly' ? 'Month' : 'Date'}
                  </th>
                  <th scope="col" className="px-5 py-3 text-right font-semibold">
                    Bookings
                  </th>
                  <th scope="col" className="px-5 py-3 text-right font-semibold">
                    Completed
                  </th>
                  <th scope="col" className="px-5 py-3 text-right font-semibold">
                    Cancelled
                  </th>
                  <th scope="col" className="px-5 py-3 text-right font-semibold">
                    Revenue
                  </th>
                  <th scope="col" className="px-5 py-3 text-right font-semibold">
                    Collected
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((row) => (
                  <tr key={row.date || row.month} className="transition hover:bg-slate-50">
                    <td className="whitespace-nowrap px-5 py-3 font-medium text-slate-900">
                      {row.label || row.date || row.month}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3 text-right text-slate-600">
                      {formatNumber(row.totalBookings)}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3 text-right text-slate-600">
                      {formatNumber(row.completedBookings)}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3 text-right text-slate-500">
                      {formatNumber(row.cancelledBookings)}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3 text-right font-semibold text-slate-900">
                      {formatMoney(row.revenue, symbol)}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3 text-right text-slate-600">
                      {formatMoney(row.collected, symbol)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t-2 border-slate-200 bg-slate-50 font-semibold text-slate-900">
                <tr>
                  <td className="whitespace-nowrap px-5 py-3">Total</td>
                  <td className="whitespace-nowrap px-5 py-3 text-right">
                    {formatNumber(totals.totalBookings)}
                  </td>
                  <td className="whitespace-nowrap px-5 py-3 text-right">
                    {formatNumber(totals.completedBookings)}
                  </td>
                  <td className="whitespace-nowrap px-5 py-3 text-right">
                    {formatNumber(totals.cancelledBookings)}
                  </td>
                  <td className="whitespace-nowrap px-5 py-3 text-right text-green-700">
                    {formatMoney(totals.revenue, symbol)}
                  </td>
                  <td className="whitespace-nowrap px-5 py-3 text-right">
                    {formatMoney(totals.collected, symbol)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        ) : (
          <EmptyState
            title="No revenue data for this period"
            description="Try selecting a different month or date range, or clear the filter to view all time."
          />
        )}
      </Card>

      {byPaymentMethod.length || byVehicleType.length ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <BreakdownMiniCard
            title="By payment method"
            rows={byPaymentMethod}
            labelKey="method"
            symbol={symbol}
          />
          <BreakdownMiniCard
            title="By vehicle category"
            rows={byVehicleType}
            labelKey="vehicleType"
            symbol={symbol}
          />
        </div>
      ) : null}
    </div>
  );
}

function MiniMetric({ label, value, tone = 'text-slate-900' }) {
  return (
    <div className="rounded-lg bg-slate-50 px-3.5 py-2.5 ring-1 ring-slate-200/70">
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <p className={`mt-1 text-lg font-bold tracking-tight ${tone}`}>{value}</p>
    </div>
  );
}

function BreakdownMiniCard({ title, rows, labelKey, symbol }) {
  return (
    <Card>
      <CardHeader title={title} />
      {rows.length ? (
        <ul className="mt-3 divide-y divide-slate-100 text-sm">
          {rows.map((row) => (
            <li key={row[labelKey]} className="flex items-center justify-between gap-3 py-2.5">
              <div>
                <p className="font-medium text-slate-900">{row[labelKey]}</p>
                <p className="text-xs text-slate-500">
                  {formatNumber(row.completedBookings)} completed of {formatNumber(row.totalBookings)}{' '}
                  booking{row.totalBookings === 1 ? '' : 's'}
                </p>
              </div>
              <span className="font-semibold text-slate-900">{formatMoney(row.revenue, symbol)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-sm text-slate-500">No bookings in this period.</p>
      )}
    </Card>
  );
}

/**
 * Print-only executive report layout used when printing or saving as PDF.
 */
export function PrintableRevenueReport({ report, fallbackSummary, adminName }) {
  const filter = report?.filter || fallbackSummary?.filter || { mode: 'all', label: 'All time' };
  const summary = report?.summary || {
    totalRevenue: fallbackSummary?.revenue?.total ?? 0,
    completedBookings: fallbackSummary?.revenue?.completedBookings ?? 0,
    averageFare: fallbackSummary?.revenue?.averageFare ?? 0,
    totalBookings: fallbackSummary?.bookings?.total ?? 0,
    pendingBookings: fallbackSummary?.bookings?.pending ?? 0,
    activeBookings: fallbackSummary?.bookings?.active ?? 0,
    cancelledBookings: fallbackSummary?.bookings?.cancelled ?? 0,
    collectedPayments: fallbackSummary?.payments?.collected ?? 0,
    outstandingPayments: fallbackSummary?.payments?.outstanding ?? 0,
    currencySymbol: fallbackSummary?.revenue?.currencySymbol || '₹',
  };
  const breakdown = report?.breakdown || fallbackSummary?.reportBreakdown || {};
  const bookings = report?.bookings || [];
  const symbol = summary.currencySymbol || '₹';
  const periodRows = filter.mode === 'all' ? breakdown.monthly || [] : breakdown.daily || [];

  return (
    <div className="hidden print:block print:text-slate-900">
      {/* Header */}
      <div className="border-b-2 border-slate-900 pb-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              {APP_NAME}
            </p>
            <h1 className="mt-1 text-2xl font-bold text-slate-900">Revenue &amp; Booking Report</h1>
            <p className="mt-1 text-sm text-slate-700">
              Period: <strong>{filter.label || 'All time'}</strong>
            </p>
          </div>
          <div className="text-right text-xs text-slate-600">
            <p>Generated: {formatDateTime(report?.generatedAt || new Date().toISOString())}</p>
            {adminName ? <p className="mt-0.5">Prepared by: {adminName}</p> : null}
            <p className="mt-0.5">Basis: Completed bookings only</p>
          </div>
        </div>
      </div>

      {/* KPI Summary */}
      <div className="mt-5 grid grid-cols-4 gap-3">
        <div className="rounded-lg border border-slate-300 p-3">
          <p className="text-xs text-slate-500">Total Revenue</p>
          <p className="mt-1 text-lg font-bold text-slate-900">
            {formatMoney(summary.totalRevenue, symbol)}
          </p>
        </div>
        <div className="rounded-lg border border-slate-300 p-3">
          <p className="text-xs text-slate-500">Completed / Total</p>
          <p className="mt-1 text-lg font-bold text-slate-900">
            {formatNumber(summary.completedBookings)} / {formatNumber(summary.totalBookings)}
          </p>
        </div>
        <div className="rounded-lg border border-slate-300 p-3">
          <p className="text-xs text-slate-500">Average Fare</p>
          <p className="mt-1 text-lg font-bold text-slate-900">
            {formatMoney(summary.averageFare, symbol)}
          </p>
        </div>
        <div className="rounded-lg border border-slate-300 p-3">
          <p className="text-xs text-slate-500">Collected Payments</p>
          <p className="mt-1 text-lg font-bold text-slate-900">
            {formatMoney(summary.collectedPayments, symbol)}
          </p>
        </div>
      </div>

      {/* Period Breakdown */}
      {periodRows.length ? (
        <div className="mt-6">
          <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-slate-700">
            {filter.mode === 'all' ? 'Monthly Revenue Breakdown' : 'Daily Revenue Breakdown'}
          </h2>
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="border-y border-slate-300 bg-slate-100 text-left">
                <th className="px-2.5 py-2 font-semibold">
                  {filter.mode === 'all' ? 'Month' : 'Date'}
                </th>
                <th className="px-2.5 py-2 text-right font-semibold">Total</th>
                <th className="px-2.5 py-2 text-right font-semibold">Completed</th>
                <th className="px-2.5 py-2 text-right font-semibold">Cancelled</th>
                <th className="px-2.5 py-2 text-right font-semibold">Revenue</th>
                <th className="px-2.5 py-2 text-right font-semibold">Collected</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {periodRows.map((row) => (
                <tr key={row.date || row.month} className="break-inside-avoid">
                  <td className="px-2.5 py-1.5 font-medium">{row.label || row.date || row.month}</td>
                  <td className="px-2.5 py-1.5 text-right">{formatNumber(row.totalBookings)}</td>
                  <td className="px-2.5 py-1.5 text-right">{formatNumber(row.completedBookings)}</td>
                  <td className="px-2.5 py-1.5 text-right">{formatNumber(row.cancelledBookings)}</td>
                  <td className="px-2.5 py-1.5 text-right font-semibold">
                    {formatMoney(row.revenue, symbol)}
                  </td>
                  <td className="px-2.5 py-1.5 text-right">{formatMoney(row.collected, symbol)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {/* Bookings Ledger */}
      {bookings.length ? (
        <div className="mt-6">
          <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-slate-700">
            Bookings ({formatNumber(bookings.length)})
          </h2>
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="border-y border-slate-300 bg-slate-100 text-left">
                <th className="px-2 py-2 font-semibold">Code</th>
                <th className="px-2 py-2 font-semibold">Date</th>
                <th className="px-2 py-2 font-semibold">Customer</th>
                <th className="px-2 py-2 font-semibold">Category</th>
                <th className="px-2 py-2 font-semibold">Status</th>
                <th className="px-2 py-2 font-semibold">Payment</th>
                <th className="px-2 py-2 text-right font-semibold">Fare</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {bookings.map((b) => (
                <tr key={b.id} className="break-inside-avoid">
                  <td className="px-2 py-1.5 font-mono font-semibold">{b.bookingCode}</td>
                  <td className="px-2 py-1.5 whitespace-nowrap">{formatDateTime(b.createdAt)}</td>
                  <td className="px-2 py-1.5">{b.customerName}</td>
                  <td className="px-2 py-1.5">{b.vehicleTypeName}</td>
                  <td className="px-2 py-1.5">
                    <Badge tone={BOOKING_STATUS_TONE[b.bookingStatus] || 'slate'}>
                      {b.bookingStatus}
                    </Badge>
                  </td>
                  <td className="px-2 py-1.5">
                    {b.paymentMethod} · {b.paymentStatus}
                  </td>
                  <td className="px-2 py-1.5 text-right font-semibold">
                    {formatMoney(b.fare, b.currencySymbol || symbol)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}
