import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Card, PageHeader, StatTile } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Pagination } from '../../components/ui/Pagination';
import { SelectField, TextField } from '../../components/ui/Field';
import { Badge, EmptyState, ErrorState } from '../../components/ui/Feedback';
import { SectionSpinner } from '../../components/ui/Spinner';
import { api, toApiError, unwrap } from '../../lib/api';
import { formatDate, formatMoney, formatNumber, formatRelative } from '../../lib/format';
import {
  BOOKING_STATUS_TONE,
  DEFAULT_BOOKING_OPTIONS,
  DRIVER_ALLOCATION_STATUS,
  DRIVER_ALLOCATION_TONE,
  PAYMENT_STATUS_TONE,
} from '../../lib/bookingConstants';

/**
 * Every booking, with the filter an operator opens this page to use: which
 * bookings still need a driver.
 *
 * Filter state lives in the URL rather than in component state, the same way
 * the vehicle and driver lists work, so a filtered view can be bookmarked,
 * shared with a colleague and survives the back button. The search box is
 * debounced, so typing a booking code fires one request rather than one per
 * keystroke.
 *
 * The counts above the table come from their own endpoint and deliberately do
 * not change with the filters: "6 awaiting a driver" is a fact about the
 * business, and recomputing it from the current page of results would make it
 * drop to zero the moment somebody searched for a name.
 */
export function BookingListPage() {
  const [params, setParams] = useSearchParams();

  const [data, setData] = useState(null);
  const [counts, setCounts] = useState(null);
  const [options, setOptions] = useState(DEFAULT_BOOKING_OPTIONS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [busyBookingId, setBusyBookingId] = useState(null);

  // The raw text in the box, before debouncing into the URL.
  const [searchText, setSearchText] = useState(params.get('search') || '');

  const query = useMemo(
    () => ({
      page: Number(params.get('page')) || 1,
      limit: Number(params.get('limit')) || 20,
      search: params.get('search') || '',
      bookingStatus: params.get('bookingStatus') || '',
      paymentStatus: params.get('paymentStatus') || '',
      driverAllocated: params.get('driverAllocated') || '',
      sortBy: params.get('sortBy') || 'createdAt',
      sortDir: params.get('sortDir') || 'desc',
    }),
    [params]
  );

  /** Writes a filter into the URL, resetting to page 1 unless paging. */
  const setFilter = useCallback(
    (patch) => {
      const next = new URLSearchParams(params);
      for (const [key, value] of Object.entries(patch)) {
        if (value === '' || value === null || value === undefined) next.delete(key);
        else next.set(key, String(value));
      }
      if (!('page' in patch)) next.delete('page');
      setParams(next, { replace: true });
    },
    [params, setParams]
  );

  // Debounce the search box into the URL.
  useEffect(() => {
    const current = params.get('search') || '';
    if (searchText === current) return undefined;

    const timer = setTimeout(() => setFilter({ search: searchText }), 350);
    return () => clearTimeout(timer);
  }, [searchText, params, setFilter]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const response = await api.get('/admin/bookings/options');
        if (!cancelled) setOptions(unwrap(response));
      } catch {
        // The hardcoded fallbacks are good enough for the dropdowns.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const search = new URLSearchParams();
      for (const [key, value] of Object.entries(query)) {
        if (value !== '' && value !== null && value !== undefined) search.set(key, String(value));
      }

      // One round trip for the page, one for the business-wide counts. The
      // counts are allowed to fail on their own without emptying the table.
      const [listResponse, summaryResponse] = await Promise.allSettled([
        api.get(`/admin/bookings?${search.toString()}`),
        api.get('/admin/bookings/summary'),
      ]);

      if (listResponse.status === 'rejected') throw listResponse.reason;
      setData(unwrap(listResponse.value));

      if (summaryResponse.status === 'fulfilled') {
        setCounts(unwrap(summaryResponse.value));
      }
    } catch (caught) {
      setError(toApiError(caught));
    } finally {
      setLoading(false);
    }
  }, [query]);

  useEffect(() => {
    load();
  }, [load]);

  async function handleQuickApproval(bookingId, status) {
    setBusyBookingId(bookingId);
    setError(null);
    try {
      await api.patch(`/admin/bookings/${bookingId}/status`, {
        status,
        note: status === 'Confirmed' ? 'Confirmed by admin.' : 'Rejected by admin.',
      });
      await load();
    } catch (caught) {
      setError(toApiError(caught));
    } finally {
      setBusyBookingId(null);
    }
  }

  const items = data?.items || [];
  const total = data?.total || 0;
  const hasFilters = Boolean(
    query.search || query.bookingStatus || query.paymentStatus || query.driverAllocated
  );

  return (
    <>
      <PageHeader
        title="Bookings"
        description="Every booking the customer app created. Open one to allocate a driver - the customer is texted their name and number as soon as you do."
        action={
          <Button variant="secondary" onClick={load} loading={loading} loadingLabel="Refreshing">
            Refresh
          </Button>
        }
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile
          label="Bookings"
          value={formatNumber(counts?.bookings?.total)}
          hint={`${formatNumber(counts?.bookings?.today)} today`}
          loading={!counts}
          tone="brand"
        />
        <StatTile
          label="Awaiting a driver"
          value={formatNumber(counts?.bookings?.awaitingDriver)}
          hint="Live bookings with nobody allocated"
          loading={!counts}
          tone="amber"
        />
        <StatTile
          label="Payments to verify"
          value={formatNumber(counts?.payments?.awaitingVerification)}
          hint="Customer says they paid"
          loading={!counts}
          tone="amber"
        />
        <StatTile
          label="Collected"
          value={formatMoney(counts?.payments?.collected)}
          hint={counts?.payments?.basis}
          loading={!counts}
          tone="green"
        />
      </div>

      <Card padded={false}>
        <div className="grid gap-3 border-b border-slate-100 p-5 sm:grid-cols-2 xl:grid-cols-4">
          <TextField
            label="Search"
            placeholder="Booking code, customer, plate, reference"
            value={searchText}
            onChange={(event) => setSearchText(event.target.value)}
          />

          <SelectField
            label="Driver"
            value={query.driverAllocated}
            onChange={(event) => setFilter({ driverAllocated: event.target.value })}
          >
            <option value="">Any</option>
            <option value="false">Needs a driver</option>
            <option value="true">Driver allocated</option>
          </SelectField>

          <SelectField
            label="Booking status"
            value={query.bookingStatus}
            onChange={(event) => setFilter({ bookingStatus: event.target.value })}
          >
            <option value="">All statuses</option>
            {(options.bookingStatuses || []).map((status) => (
              <option key={status} value={status}>
                {status}
              </option>
            ))}
          </SelectField>

          <SelectField
            label="Payment status"
            value={query.paymentStatus}
            onChange={(event) => setFilter({ paymentStatus: event.target.value })}
          >
            <option value="">All payments</option>
            {(options.paymentStatuses || []).map((status) => (
              <option key={status} value={status}>
                {status}
              </option>
            ))}
          </SelectField>
        </div>

        {loading && !data ? (
          <SectionSpinner label="Loading bookings" />
        ) : error ? (
          <ErrorState message={error.message} onRetry={load} />
        ) : items.length === 0 ? (
          <EmptyState
            title={hasFilters ? 'No bookings match those filters' : 'No bookings yet'}
            description={
              hasFilters
                ? 'Try clearing the filters, or search for a booking code.'
                : 'Bookings made in the customer app will appear here.'
            }
            action={
              hasFilters ? (
                <Button
                  variant="secondary"
                  onClick={() => {
                    setSearchText('');
                    setParams(new URLSearchParams(), { replace: true });
                  }}
                >
                  Clear filters
                </Button>
              ) : null
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="admin-table min-w-full divide-y divide-slate-100 text-sm">
              <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3">Booking</th>
                  <th className="px-5 py-3">Customer</th>
                  <th className="px-5 py-3">Vehicle</th>
                  <th className="px-5 py-3">Dates</th>
                  <th className="px-5 py-3">Driver</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Amount</th>
                  <th className="px-5 py-3" />
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100">
                {items.map((booking) => (
                  <tr key={booking.id} className="align-top transition hover:bg-slate-50">
                    <td className="px-5 py-3">
                      <Link
                        to={`/bookings/${booking.id}`}
                        className="font-semibold text-brand-700 hover:underline"
                      >
                        {booking.bookingCode}
                      </Link>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {formatRelative(booking.createdAt)}
                      </p>
                    </td>

                    <td className="px-5 py-3">
                      <p className="font-medium text-slate-800">{booking.customerName || '--'}</p>
                      <p className="text-xs text-slate-500">{booking.customerPhone || '--'}</p>
                    </td>

                    <td className="px-5 py-3">
                      <p className="font-medium text-slate-800">
                        {booking.vehicleName || booking.vehicleTypeName || '--'}
                      </p>
                      <p className="text-xs text-slate-500">
                        {booking.registrationNumber || '--'}
                      </p>
                    </td>

                    <td className="px-5 py-3 whitespace-nowrap">
                      {booking.hireStartAt ? (
                        <>
                          <p className="text-slate-800">{formatDate(booking.hireStartAt)}</p>
                          <p className="text-xs text-slate-500">
                            to {formatDate(booking.hireEndAt)}
                            {booking.hireDays ? ` (${booking.hireDays}d)` : ''}
                          </p>
                        </>
                      ) : (
                        <span className="text-slate-400">--</span>
                      )}
                    </td>

                    <td className="px-5 py-3">
                      <Badge
                        tone={
                          DRIVER_ALLOCATION_TONE[booking.driverAllocationStatus] || 'slate'
                        }
                      >
                        {booking.driverAllocationStatus ===
                        DRIVER_ALLOCATION_STATUS.ALLOCATED
                          ? booking.driverName || 'Allocated'
                          : 'Needs a driver'}
                      </Badge>
                      {booking.driverCode ? (
                        <p className="mt-0.5 text-xs text-slate-500">{booking.driverCode}</p>
                      ) : null}
                    </td>

                    <td className="px-5 py-3">
                      <Badge tone={BOOKING_STATUS_TONE[booking.bookingStatus] || 'slate'}>
                        {booking.bookingStatus}
                      </Badge>
                      <div className="mt-1">
                        <Badge tone={PAYMENT_STATUS_TONE[booking.paymentStatus] || 'slate'}>
                          {booking.paymentStatus}
                        </Badge>
                      </div>
                    </td>

                    <td className="px-5 py-3 text-right whitespace-nowrap font-medium text-slate-800">
                      {formatMoney(booking.amountDue ?? booking.displayFare, booking.currencySymbol)}
                    </td>

                    <td className="px-5 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        {booking.bookingStatus === 'Pending' ? (
                          <>
                            <button
                              type="button"
                              disabled={busyBookingId === booking.id}
                              onClick={() => handleQuickApproval(booking.id, 'Confirmed')}
                              className="rounded-md bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              disabled={busyBookingId === booking.id}
                              onClick={() => handleQuickApproval(booking.id, 'Cancelled')}
                              className="rounded-md bg-rose-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                            >
                              Reject
                            </button>
                          </>
                        ) : null}
                        <Link
                          to={`/bookings/${booking.id}`}
                          className="text-sm font-semibold text-brand-700 hover:underline"
                        >
                          Open
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {data ? (
          <Pagination
            page={data.page}
            limit={data.limit}
            total={total}
            hasMore={data.hasMore}
            busy={loading}
            onPage={(page) => setFilter({ page })}
          />
        ) : null}
      </Card>
    </>
  );
}
