import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Card, PageHeader, StatTile } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Pagination } from '../../components/ui/Pagination';
import { SelectField, TextField } from '../../components/ui/Field';
import { Alert, Badge, EmptyState, ErrorState } from '../../components/ui/Feedback';
import { SectionSpinner } from '../../components/ui/Spinner';
import { api, toApiError, unwrap } from '../../lib/api';
import { formatDate, formatNumber, formatRelative } from '../../lib/format';
import { DEFAULT_DRIVER_OPTIONS, DRIVER_STATUS_LABELS, DRIVER_STATUS_TONE } from '../../lib/driverConstants';
import { AVAILABILITY_LABELS, AVAILABILITY_TONE, labelFor } from '../../lib/vehicleConstants';

/**
 * The Driver Collection: every driver on the roster, with the Driver ID that
 * dispatch reads over the phone.
 *
 * Filter state lives in the URL rather than in component state, the same way
 * the vehicle list works, so a filtered view can be bookmarked, shared with a
 * colleague and survives the back button. The search box is debounced, so
 * typing a driver ID fires one request rather than one per keystroke.
 *
 * The counts above the table come from their own endpoint and deliberately do
 * not change with the filters: "4 available" is a fact about the roster, and
 * recomputing it from the current page of results would make it drop to 0 the
 * moment somebody searched for a name.
 */
export function DriverListPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();

  const [data, setData] = useState(null);
  const [counts, setCounts] = useState(null);
  const [options, setOptions] = useState(DEFAULT_DRIVER_OPTIONS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [confirmId, setConfirmId] = useState(null);

  // The raw text in the box, before debouncing into the URL.
  const [searchText, setSearchText] = useState(params.get('search') || '');

  const query = useMemo(
    () => ({
      page: Number(params.get('page')) || 1,
      limit: Number(params.get('limit')) || 20,
      search: params.get('search') || '',
      status: params.get('status') || '',
      unassigned: params.get('unassigned') || '',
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
        const response = await api.get('/admin/drivers/options');
        if (!cancelled) setOptions(unwrap(response));
      } catch {
        // The hardcoded fallbacks are good enough for the status dropdown.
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

      // One round trip for the page, one for the roster-wide counts. The
      // counts are allowed to fail on their own without emptying the table.
      const [listResponse, summaryResponse] = await Promise.allSettled([
        api.get(`/admin/drivers?${search.toString()}`),
        api.get('/admin/drivers/summary'),
      ]);

      if (listResponse.status === 'rejected') throw listResponse.reason;
      setData(unwrap(listResponse.value));

      if (summaryResponse.status === 'fulfilled') {
        setCounts(unwrap(summaryResponse.value).drivers);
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

  async function handleDelete(driver) {
    setDeletingId(driver.id);
    setNotice(null);
    try {
      await api.delete(`/admin/drivers/${driver.id}`);
      setNotice(`${driver.fullName} (${driver.driverId}) was removed from the roster.`);
      setConfirmId(null);
      await load();
    } catch (caught) {
      setError(toApiError(caught));
    } finally {
      setDeletingId(null);
    }
  }

  const items = data?.items || [];
  const total = data?.total || 0;
  const hasFilters = Boolean(query.search || query.status || query.unassigned);

  return (
    <>
      <PageHeader
        title="Driver Collection"
        description="Every driver on the roster, their Driver ID and the vehicle they take out."
        action={
          <Button onClick={() => navigate('/drivers/new')}>
            <svg viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4" aria-hidden="true">
              <path d="M10 4.5a.75.75 0 0 1 .75.75v4h4a.75.75 0 0 1 0 1.5h-4v4a.75.75 0 0 1-1.5 0v-4h-4a.75.75 0 0 1 0-1.5h4v-4A.75.75 0 0 1 10 4.5Z" />
            </svg>
            Add driver
          </Button>
        }
      />

      {/*
        Shown while the first load is in flight, and once the counts arrive.
        If the list loads but the counts request fails the row is dropped
        rather than left pulsing or filled with zeroes - a missing row is
        honest, an eternal skeleton and a wrong "0 available" are not.
      */}
      <div
        className={`mb-4 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4 ${
          counts || loading ? '' : 'hidden'
        }`}
      >
        <StatTile
          label="Drivers on the roster"
          value={formatNumber(counts?.total)}
          hint={counts ? `${formatNumber(counts.active)} still employed` : null}
          tone="brand"
          loading={!counts}
          icon={<IconDriver className="h-5 w-5" />}
        />
        <StatTile
          label="Available now"
          value={formatNumber(counts?.available)}
          hint="Free to be dispatched"
          tone="green"
          loading={!counts}
          icon={<IconDriver className="h-5 w-5" />}
        />
        <StatTile
          label="On a trip"
          value={formatNumber(counts?.onTrip)}
          hint={counts ? `${formatNumber(counts.offDuty)} off duty` : null}
          tone="amber"
          loading={!counts}
          icon={<IconRoute className="h-5 w-5" />}
        />
        <StatTile
          label="With a vehicle"
          value={formatNumber(counts?.withVehicle)}
          hint="Assigned a car from the fleet"
          tone="slate"
          loading={!counts}
          icon={<IconCar className="h-5 w-5" />}
        />
      </div>

      {notice ? (
        <Alert tone="success" className="mb-4" onDismiss={() => setNotice(null)}>
          {notice}
        </Alert>
      ) : null}

      <Card className="mb-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <TextField
            label="Search"
            placeholder="Driver ID, name, phone or licence"
            value={searchText}
            onChange={(event) => setSearchText(event.target.value)}
            className="lg:col-span-2"
          />

          <SelectField
            label="Status"
            value={query.status}
            onChange={(event) => setFilter({ status: event.target.value })}
          >
            <option value="">Any status</option>
            {(options.statuses || []).map((value) => (
              <option key={value} value={value}>
                {labelFor(DRIVER_STATUS_LABELS, value)}
              </option>
            ))}
          </SelectField>

          <SelectField
            label="Sort by"
            value={`${query.sortBy}:${query.sortDir}`}
            onChange={(event) => {
              const [sortBy, sortDir] = event.target.value.split(':');
              setFilter({ sortBy, sortDir });
            }}
          >
            <option value="createdAt:desc">Newest first</option>
            <option value="createdAt:asc">Oldest first</option>
            <option value="driverId:asc">Driver ID</option>
            <option value="fullName:asc">Name A-Z</option>
            <option value="licenceExpiryDate:asc">Licence expiring soonest</option>
          </SelectField>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
          <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-600">
            <input
              type="checkbox"
              checked={query.unassigned === 'true'}
              onChange={(event) => setFilter({ unassigned: event.target.checked ? 'true' : '' })}
              className="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-600"
            />
            Only drivers with no vehicle assigned
          </label>

          {hasFilters ? (
            <div className="flex items-center gap-3">
              <p className="text-sm text-slate-500">
                {loading ? 'Searching...' : `${total} driver${total === 1 ? '' : 's'} match`}
              </p>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setSearchText('');
                  setParams(new URLSearchParams(), { replace: true });
                }}
              >
                Clear filters
              </Button>
            </div>
          ) : null}
        </div>
      </Card>

      <Card padded={false}>
        {loading && !data ? (
          <SectionSpinner label="Loading drivers" />
        ) : error ? (
          <ErrorState message={error.message} onRetry={load} />
        ) : !items.length ? (
          <EmptyState
            title={hasFilters ? 'No drivers match those filters' : 'No drivers yet'}
            description={
              hasFilters
                ? 'Try widening the search, or clear the filters.'
                : 'Save your first driver. Leave the Driver ID blank and the next one in the sequence is assigned automatically.'
            }
            action={
              hasFilters ? null : <Button onClick={() => navigate('/drivers/new')}>Add driver</Button>
            }
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="admin-table min-w-full divide-y divide-slate-200 text-sm">
                <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th scope="col" className="px-5 py-3 font-semibold">
                      Driver ID
                    </th>
                    <th scope="col" className="px-5 py-3 font-semibold">
                      Driver
                    </th>
                    <th scope="col" className="px-5 py-3 font-semibold">
                      Licence
                    </th>
                    <th scope="col" className="px-5 py-3 font-semibold">
                      Assigned vehicle
                    </th>
                    <th scope="col" className="px-5 py-3 font-semibold">
                      Status
                    </th>
                    <th scope="col" className="px-5 py-3 font-semibold">
                      Added
                    </th>
                    <th scope="col" className="px-5 py-3 text-right font-semibold">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-100">
                  {items.map((driver) => (
                    <tr key={driver.id} className="transition hover:bg-slate-50">
                      <td className="whitespace-nowrap px-5 py-3">
                        <Link
                          to={`/drivers/${driver.id}`}
                          className="font-mono text-xs font-semibold text-brand-700 hover:underline"
                        >
                          {driver.driverId}
                        </Link>
                      </td>

                      <td className="px-5 py-3">
                        <div className="min-w-0">
                          <Link
                            to={`/drivers/${driver.id}`}
                            className="block truncate font-semibold text-slate-900 hover:text-brand-700"
                          >
                            {driver.fullName}
                          </Link>
                          <p className="truncate text-xs text-slate-500">
                            {driver.phone}
                            {driver.city ? ` · ${driver.city}` : ''}
                          </p>
                        </div>
                      </td>

                      <td className="whitespace-nowrap px-5 py-3 text-xs">
                        <p className="font-mono font-semibold text-slate-700">
                          {driver.licenceNumber}
                        </p>
                        {driver.licenceExpiryDate ? (
                          <p
                            className={
                              driver.isLicenceExpired ? 'font-medium text-red-600' : 'text-slate-400'
                            }
                          >
                            {driver.isLicenceExpired ? 'Expired ' : 'Expires '}
                            {formatDate(driver.licenceExpiryDate)}
                          </p>
                        ) : (
                          <p className="text-slate-400">No expiry on file</p>
                        )}
                      </td>

                      <td className="whitespace-nowrap px-5 py-3">
                        <AssignedVehicle vehicle={driver.assignedVehicle} />
                      </td>

                      <td className="whitespace-nowrap px-5 py-3">
                        <Badge tone={DRIVER_STATUS_TONE[driver.status] || 'slate'}>
                          {labelFor(DRIVER_STATUS_LABELS, driver.status)}
                        </Badge>
                        {!driver.isActive ? (
                          <p className="mt-1">
                            <Badge tone="slate">No longer employed</Badge>
                          </p>
                        ) : null}
                      </td>

                      <td className="whitespace-nowrap px-5 py-3 text-slate-500">
                        {formatRelative(driver.createdAt)}
                      </td>

                      <td className="whitespace-nowrap px-5 py-3 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <Link
                            to={`/drivers/${driver.id}`}
                            className="rounded px-2 py-1 text-xs font-semibold text-brand-700 transition hover:bg-brand-50"
                          >
                            Edit
                          </Link>

                          {confirmId === driver.id ? (
                            <Button
                              size="sm"
                              variant="danger"
                              loading={deletingId === driver.id}
                              loadingLabel="Deleting"
                              onClick={() => handleDelete(driver)}
                              className="text-xs"
                            >
                              Confirm
                            </Button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmId(driver.id)}
                              className="rounded px-2 py-1 text-xs font-semibold text-slate-500 transition hover:bg-red-50 hover:text-red-600"
                            >
                              Delete
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <Pagination
              page={data.page}
              limit={data.limit}
              total={total}
              hasMore={data.hasMore}
              onPage={(page) => setFilter({ page })}
              busy={loading}
            />
          </>
        )}
      </Card>
    </>
  );
}

/**
 * The car this driver takes out, with that car's own availability.
 *
 * Showing the vehicle's status here rather than only on the vehicle list is
 * the point of the column: a dispatcher looking for somebody to send wants to
 * know in one glance whether the driver is free *and* whether their car is.
 */
function AssignedVehicle({ vehicle }) {
  if (!vehicle) {
    return <span className="text-xs text-slate-400">Not assigned</span>;
  }

  return (
    <div className="min-w-0">
      <Link
        to={`/vehicles/${vehicle.id}`}
        className="block truncate text-sm font-medium text-slate-900 hover:text-brand-700"
      >
        {vehicle.name || 'Vehicle'}
      </Link>
      <p className="flex items-center gap-1.5 text-xs">
        <span className="font-mono text-slate-500">{vehicle.registrationNumber || '--'}</span>
        {vehicle.availabilityStatus ? (
          <Badge tone={AVAILABILITY_TONE[vehicle.availabilityStatus] || 'slate'}>
            {labelFor(AVAILABILITY_LABELS, vehicle.availabilityStatus)}
          </Badge>
        ) : null}
      </p>
    </div>
  );
}

/* --- Icons. Inline, so there is no icon package to keep in step. --------- */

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

function IconRoute({ className }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <circle cx="6" cy="6.5" r="2.2" stroke="currentColor" strokeWidth="1.7" />
      <circle cx="18" cy="17.5" r="2.2" stroke="currentColor" strokeWidth="1.7" />
      <path
        d="M8.2 6.5h5.3a3 3 0 0 1 0 6H10a3 3 0 0 0 0 6h5.8"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
    </svg>
  );
}

function IconCar({ className }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M5 17h14M4.8 17l1.3-5.4A2 2 0 0 1 8 10h8a2 2 0 0 1 1.9 1.6L19.2 17"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
    </svg>
  );
}
