import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Card, PageHeader, StatTile } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Pagination } from '../../components/ui/Pagination';
import { SelectField, TextField } from '../../components/ui/Field';
import { Alert, Badge, EmptyState, ErrorState } from '../../components/ui/Feedback';
import { SectionSpinner } from '../../components/ui/Spinner';
import { api, resolveMediaUrl, toApiError, unwrap } from '../../lib/api';
import { formatMoney, formatNumber, formatRelative } from '../../lib/format';
import {
  AVAILABILITY_LABELS,
  AVAILABILITY_TONE,
  DEFAULT_OPTIONS,
  FUEL_TYPE_LABELS,
  TRANSMISSION_LABELS,
  VEHICLE_CATEGORY_LABELS,
  labelFor,
} from '../../lib/vehicleConstants';

/**
 * The fleet list: filters, search, sorting and pagination.
 *
 * Filter state lives in the URL rather than in component state, so a filtered
 * view can be bookmarked, shared with a colleague, and survives the back
 * button. The effect below reads the query string on every change, which makes
 * the URL the single source of truth.
 *
 * The search box is debounced, so typing a registration number fires one
 * request rather than one per keystroke.
 *
 * The counts above the table come from their own endpoint and deliberately do
 * not change with the filters: "6 available" is a fact about the fleet, and
 * recomputing it from the current page of results would make it drop to 0 the
 * moment somebody searched for a plate.
 */
export function VehicleListPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();

  const [data, setData] = useState(null);
  const [counts, setCounts] = useState(null);
  const [options, setOptions] = useState(DEFAULT_OPTIONS);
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
      category: params.get('category') || '',
      availabilityStatus: params.get('availabilityStatus') || '',
      fuelType: params.get('fuelType') || '',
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
        const response = await api.get('/admin/vehicles/options');
        if (!cancelled) setOptions(unwrap(response));
      } catch {
        // The hardcoded fallbacks are good enough for the filter dropdowns.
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

      // One round trip for the page, one for the fleet-wide counts. The counts
      // are allowed to fail on their own without emptying the table.
      const [listResponse, summaryResponse] = await Promise.allSettled([
        api.get(`/admin/vehicles?${search.toString()}`),
        api.get('/admin/vehicles/summary'),
      ]);

      if (listResponse.status === 'rejected') throw listResponse.reason;
      setData(unwrap(listResponse.value));

      if (summaryResponse.status === 'fulfilled') {
        setCounts(unwrap(summaryResponse.value).vehicles);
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

  async function handleDelete(vehicle) {
    setDeletingId(vehicle.id);
    setNotice(null);
    try {
      await api.delete(`/admin/vehicles/${vehicle.id}`);
      setNotice(`${vehicle.name} (${vehicle.registrationNumber}) was deleted.`);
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
  const hasFilters = Boolean(
    query.search || query.category || query.availabilityStatus || query.fuelType
  );

  return (
    <>
      <PageHeader
        title="Vehicles"
        description="The fleet. Everything saved here is served to the customer app."
        action={
          <Button onClick={() => navigate('/vehicles/new')}>
            <svg viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4" aria-hidden="true">
              <path d="M10 4.5a.75.75 0 0 1 .75.75v4h4a.75.75 0 0 1 0 1.5h-4v4a.75.75 0 0 1-1.5 0v-4h-4a.75.75 0 0 1 0-1.5h4v-4A.75.75 0 0 1 10 4.5Z" />
            </svg>
            Add vehicle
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
          label="Vehicles in the fleet"
          value={formatNumber(counts?.total)}
          hint={counts?.hiddenFromApp ? `${formatNumber(counts.hiddenFromApp)} hidden from the app` : 'All visible in the app'}
          tone="brand"
          loading={!counts}
          icon={<IconCar className="h-5 w-5" />}
        />
        <StatTile
          label="Available"
          value={formatNumber(counts?.available)}
          hint={counts ? `${formatNumber(counts.availableInApp)} bookable in the app` : null}
          tone="green"
          loading={!counts}
          icon={<IconCheck className="h-5 w-5" />}
        />
        <StatTile
          label="Booked"
          value={formatNumber(counts?.booked)}
          hint="Out on hire"
          tone="slate"
          loading={!counts}
          icon={<IconKey className="h-5 w-5" />}
        />
        <StatTile
          label="Under maintenance"
          value={formatNumber(counts?.underMaintenance)}
          hint="Off the road"
          tone="amber"
          loading={!counts}
          icon={<IconWrench className="h-5 w-5" />}
        />
      </div>

      {notice ? (
        <Alert tone="success" className="mb-4" onDismiss={() => setNotice(null)}>
          {notice}
        </Alert>
      ) : null}

      <Card className="mb-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <TextField
            label="Search"
            placeholder="Name, brand, model or plate"
            value={searchText}
            onChange={(event) => setSearchText(event.target.value)}
            className="lg:col-span-2"
          />

          <SelectField
            label="Category"
            value={query.category}
            onChange={(event) => setFilter({ category: event.target.value })}
          >
            <option value="">All categories</option>
            {options.categories.map((value) => (
              <option key={value} value={value}>
                {labelFor(VEHICLE_CATEGORY_LABELS, value)}
              </option>
            ))}
          </SelectField>

          <SelectField
            label="Availability"
            value={query.availabilityStatus}
            onChange={(event) => setFilter({ availabilityStatus: event.target.value })}
          >
            <option value="">Any status</option>
            {options.availabilityStatuses.map((value) => (
              <option key={value} value={value}>
                {labelFor(AVAILABILITY_LABELS, value)}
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
            <option value="name:asc">Name A-Z</option>
            <option value="pricePerDay:asc">Price, low to high</option>
            <option value="pricePerDay:desc">Price, high to low</option>
            <option value="year:desc">Newest model year</option>
          </SelectField>
        </div>

        {hasFilters ? (
          <div className="mt-3 flex items-center justify-between gap-3 border-t border-slate-100 pt-3">
            <p className="text-sm text-slate-500">
              {loading ? 'Searching...' : `${total} vehicle${total === 1 ? '' : 's'} match`}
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
      </Card>

      <Card padded={false}>
        {loading && !data ? (
          <SectionSpinner label="Loading vehicles" />
        ) : error ? (
          <ErrorState message={error.message} onRetry={load} />
        ) : !items.length ? (
          <EmptyState
            title={hasFilters ? 'No vehicles match those filters' : 'No vehicles yet'}
            description={
              hasFilters
                ? 'Try widening the search, or clear the filters.'
                : 'Add your first vehicle and its photos. It will appear in the customer app straight away.'
            }
            action={
              hasFilters ? null : <Button onClick={() => navigate('/vehicles/new')}>Add vehicle</Button>
            }
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="admin-table min-w-full divide-y divide-slate-200 text-sm">
                <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th scope="col" className="px-5 py-3 font-semibold">
                      Vehicle
                    </th>
                    <th scope="col" className="px-5 py-3 font-semibold">
                      Registration
                    </th>
                    <th scope="col" className="px-5 py-3 font-semibold">
                      Category
                    </th>
                    <th scope="col" className="px-5 py-3 font-semibold">
                      Specs
                    </th>
                    <th scope="col" className="px-5 py-3 text-right font-semibold">
                      Per day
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
                  {items.map((vehicle) => (
                    <tr key={vehicle.id} className="transition hover:bg-slate-50">
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-3">
                          <Thumbnail vehicle={vehicle} />
                          <div className="min-w-0">
                            <Link
                              to={`/vehicles/${vehicle.id}`}
                              className="block truncate font-semibold text-slate-900 hover:text-brand-700"
                            >
                              {vehicle.name}
                            </Link>
                            <p className="truncate text-xs text-slate-500">
                              {vehicle.brand} {vehicle.model} &middot; {vehicle.year}
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="whitespace-nowrap px-5 py-3 font-mono text-xs font-semibold text-slate-700">
                        {vehicle.registrationNumber}
                      </td>

                      <td className="whitespace-nowrap px-5 py-3 text-slate-600">
                        {labelFor(VEHICLE_CATEGORY_LABELS, vehicle.category)}
                        {vehicle.vehicleType?.name ? (
                          <p className="text-xs text-slate-400">{vehicle.vehicleType.name}</p>
                        ) : null}
                      </td>

                      <td className="whitespace-nowrap px-5 py-3 text-xs text-slate-600">
                        <p>
                          {vehicle.seatingCapacity} seats &middot;{' '}
                          {labelFor(FUEL_TYPE_LABELS, vehicle.fuelType)}
                        </p>
                        <p className="text-slate-400">
                          {labelFor(TRANSMISSION_LABELS, vehicle.transmission)}
                        </p>
                      </td>

                      <td className="whitespace-nowrap px-5 py-3 text-right font-semibold text-slate-900">
                        {formatMoney(vehicle.pricePerDay, vehicle.currencySymbol)}
                        {vehicle.pricePerKm ? (
                          <p className="text-xs font-normal text-slate-400">
                            {formatMoney(vehicle.pricePerKm, vehicle.currencySymbol)}/km
                          </p>
                        ) : null}
                      </td>

                      <td className="whitespace-nowrap px-5 py-3">
                        <AvailabilityBadge status={vehicle.availabilityStatus} />
                        {!vehicle.isActive ? (
                          <p className="mt-1">
                            <Badge tone="slate">Hidden from app</Badge>
                          </p>
                        ) : null}
                      </td>

                      <td className="whitespace-nowrap px-5 py-3 text-slate-500">
                        {formatRelative(vehicle.createdAt)}
                      </td>

                      <td className="whitespace-nowrap px-5 py-3 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <Link
                            to={`/vehicles/${vehicle.id}`}
                            className="rounded px-2 py-1 text-xs font-semibold text-brand-700 transition hover:bg-brand-50"
                          >
                            Edit
                          </Link>

                          {confirmId === vehicle.id ? (
                            <Button
                              size="sm"
                              variant="danger"
                              loading={deletingId === vehicle.id}
                              loadingLabel="Deleting"
                              onClick={() => handleDelete(vehicle)}
                              className="text-xs"
                            >
                              Confirm
                            </Button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmId(vehicle.id)}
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

function Thumbnail({ vehicle }) {
  if (vehicle.primaryImageUrl) {
    return (
      <img
        src={resolveMediaUrl(vehicle.primaryImageUrl)}
        alt=""
        loading="lazy"
        className="h-10 w-14 shrink-0 rounded object-cover ring-1 ring-slate-200"
      />
    );
  }

  return (
    <span
      className="flex h-10 w-14 shrink-0 items-center justify-center rounded bg-slate-100 text-slate-300 ring-1 ring-slate-200"
      aria-hidden="true"
      title="No photo"
    >
      <svg viewBox="0 0 24 24" fill="none" className="h-5 w-5">
        <path
          d="M5 17h14M4.8 17l1.3-5.4A2 2 0 0 1 8 10h8a2 2 0 0 1 1.9 1.6L19.2 17"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
        />
      </svg>
    </span>
  );
}


const DOT_TONES = {
  green: 'bg-green-500',
  blue: 'bg-sky-500',
  amber: 'bg-amber-500',
  red: 'bg-red-500',
  brand: 'bg-brand-500',
  slate: 'bg-slate-400',
};

/**
 * One vehicle's availability: Available, Booked, or Under maintenance.
 *
 * The coloured dot carries the same information as the badge's colour, which
 * looks redundant and is not: the badge tones are distinguishable to most
 * people but not to all, and the dot gives the status a second, shape-based
 * cue in a column that is scanned rather than read.
 */
function AvailabilityBadge({ status }) {
  const tone = AVAILABILITY_TONE[status] || 'slate';

  return (
    <Badge tone={tone} className="gap-1.5">
      <span
        className={`h-1.5 w-1.5 rounded-full ${DOT_TONES[tone] || DOT_TONES.slate}`}
        aria-hidden="true"
      />
      {labelFor(AVAILABILITY_LABELS, status)}
    </Badge>
  );
}

/* --- Icons for the count tiles. Inline, as elsewhere in the panel. ------- */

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

function IconCheck({ className }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="8.2" stroke="currentColor" strokeWidth="1.7" />
      <path
        d="M8.5 12.3l2.4 2.4 4.6-5"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function IconKey({ className }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <circle cx="8" cy="15.5" r="3.3" stroke="currentColor" strokeWidth="1.7" />
      <path
        d="M10.4 13.1 18 5.5m-2.3 0H18v2.3"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function IconWrench({ className }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M14.8 4.5a4.5 4.5 0 0 0-5.3 5.8L4 15.8V20h4.2l5.5-5.5a4.5 4.5 0 0 0 5.8-5.3l-2.8 2.8-2.7-2.7 2.8-2.8Z"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
    </svg>
  );
}
