import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Card, CardHeader, PageHeader, StatTile } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Pagination } from '../../components/ui/Pagination';
import { SelectField, TextField } from '../../components/ui/Field';
import { Alert, Badge, EmptyState, ErrorState } from '../../components/ui/Feedback';
import { SectionSpinner } from '../../components/ui/Spinner';
import { CustomerDetailPanel } from './CustomerDetailPanel';
import { api, toApiError, unwrap } from '../../lib/api';
import { formatDate, formatDateTime, formatMoney, formatNumber, formatRelative } from '../../lib/format';
import { downloadXlsx, sheetHeader, exportDateSlug } from '../../lib/excelExport';
import {
  APP_NAME,
  CUSTOMER_STATUS,
  CUSTOMER_STATUS_LABELS,
  CUSTOMER_STATUS_TONE,
} from '../../lib/constants';

/**
 * Customers: everyone registered in the mobile app.
 *
 * The strip above the table counts the whole register, not the filtered page.
 * That is deliberate and is the one thing on this page most likely to be read
 * as a bug: filtering to "blocked" still shows "Total customers 1,284". The
 * table's own count sits in the pager beneath it, and the filter summary line
 * says how many rows matched, so the two figures are never mistaken for each
 * other.
 *
 * "Active" is shown twice over, because the word means two things and an
 * operator needs both: `Active accounts` is how many are not blocked, and
 * `Active in 7 days` is how many actually opened the app. A customer can be
 * one without the other.
 */

const PAGE_TITLE = 'Customers';

export function CustomerListPage() {
  const [params, setParams] = useSearchParams();

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [openCustomerId, setOpenCustomerId] = useState(null);
  const [exporting, setExporting] = useState(false);

  const [searchText, setSearchText] = useState(params.get('search') || '');

  const query = useMemo(() => {
    const next = {
      page: Number(params.get('page')) || 1,
      limit: Number(params.get('limit')) || 20,
      sortBy: params.get('sortBy') || 'createdAt',
      sortDir: params.get('sortDir') || 'desc',
    };
    // Only send the optional filters that are actually set: an empty string
    // would fail the enum on the server rather than mean "no filter".
    if (params.get('search')) next.search = params.get('search');
    if (params.get('status')) next.status = params.get('status');
    if (params.get('activeWithin')) next.activeWithin = params.get('activeWithin');
    if (params.get('neverLoggedIn') === 'true') next.neverLoggedIn = 'true';
    return next;
  }, [params]);

  const setFilter = useCallback(
    (patch) => {
      const next = new URLSearchParams(params);
      for (const [key, value] of Object.entries(patch)) {
        if (value === '' || value == null) next.delete(key);
        else next.set(key, String(value));
      }
      // Any filter change returns to page one; without this, narrowing a
      // filter while on page 4 lands on an empty table.
      if (!('page' in patch)) next.delete('page');
      setParams(next, { replace: true });
    },
    [params, setParams]
  );

  // Debounce the search box into the URL, so a typed name is one request.
  useEffect(() => {
    const current = params.get('search') || '';
    if (searchText === current) return undefined;
    const timer = setTimeout(() => setFilter({ search: searchText }), 350);
    return () => clearTimeout(timer);
  }, [searchText, params, setFilter]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(unwrap(await api.get('/admin/customers', { params: query })));
    } catch (requestError) {
      setError(toApiError(requestError));
    } finally {
      setLoading(false);
    }
  }, [query]);

  useEffect(() => {
    load();
  }, [load]);

  async function changeStatus(customer, status) {
    setBusyId(customer.id);
    setNotice(null);
    try {
      const result = unwrap(
        await api.patch(`/admin/customers/${customer.id}/status`, { status })
      );
      setNotice({
        tone: 'success',
        message:
          status === CUSTOMER_STATUS.SUSPENDED
            ? `${result.customer.fullName} has been blocked and signed out of the app.`
            : `${result.customer.fullName} can use the app again.`,
      });
      await load();
    } catch (requestError) {
      setNotice({ tone: 'error', message: toApiError(requestError).message });
    } finally {
      setBusyId(null);
    }
  }

  /**
   * Exports every customer the current filter matches, not the visible page.
   *
   * A spreadsheet of twenty rows out of twelve hundred is a trap - it looks
   * complete - so the export re-requests the full matching set in pages of
   * 200, which is the server's cap.
   */
  async function exportAll() {
    setExporting(true);
    setNotice(null);
    try {
      const rows = [];
      let page = 1;
      let totalPages = 1;

      do {
        const batch = unwrap(
          await api.get('/admin/customers', { params: { ...query, page, limit: 200 } })
        );
        rows.push(...batch.items);
        totalPages = batch.pagination.totalPages;
        page += 1;
      } while (page <= totalPages && page <= 50);

      const counts = data?.counts || {};
      downloadXlsx(
        [
          {
            name: 'Customers',
            rows: [
              [{ value: `${APP_NAME} - Customer Register`, style: 2 }],
              ['Generated at', formatDateTime(new Date())],
              ['Rows exported', { value: rows.length, style: 3 }],
              ['Filter', describeFilter(query) || 'No filter - every customer'],
              [],
              sheetHeader([
                'Name',
                'Mobile number',
                'Email address',
                'Status',
                'Registered on',
                'Last signed in',
                'Total sign-ins',
                'Bookings',
                'Completed',
                'Cancelled',
                'Total spend',
                'Saved addresses',
                'Mobile verified',
                'Email verified',
              ]),
              ...rows.map((row) => [
                row.fullName,
                row.phone || '-',
                row.email || '-',
                CUSTOMER_STATUS_LABELS[row.status] || row.status,
                row.registeredAt ? formatDate(row.registeredAt) : '-',
                row.lastLoginAt ? formatDateTime(row.lastLoginAt) : 'Never',
                { value: row.loginCount, style: 3 },
                { value: row.bookings.total, style: 3 },
                { value: row.bookings.completed, style: 3 },
                { value: row.bookings.cancelled, style: 3 },
                { value: row.bookings.totalSpend, style: 3 },
                { value: row.savedAddressCount, style: 3 },
                row.phoneVerified ? 'Yes' : 'No',
                row.emailVerified ? 'Yes' : 'No',
              ]),
            ],
          },
          {
            name: 'Summary',
            rows: [
              [{ value: 'Customer Totals', style: 2 }],
              ['Generated at', formatDateTime(new Date())],
              [],
              sheetHeader(['Measure', 'Customers']),
              ['Total registered', { value: counts.total || 0, style: 5 }],
              ['Active accounts', { value: counts.active || 0, style: 3 }],
              ['Blocked accounts', { value: counts.suspended || 0, style: 3 }],
              ['Deletion requested', { value: counts.deletionRequested || 0, style: 3 }],
              [],
              sheetHeader(['Registrations', 'Customers']),
              ['Registered today', { value: counts.newToday || 0, style: 3 }],
              ['Registered in last 7 days', { value: counts.new7Days || 0, style: 3 }],
              ['Registered in last 30 days', { value: counts.new30Days || 0, style: 3 }],
              [],
              sheetHeader(['App usage', 'Customers']),
              ['Signed in today', { value: counts.activeToday || 0, style: 3 }],
              ['Active in last 7 days', { value: counts.active7Days || 0, style: 3 }],
              ['Active in last 30 days', { value: counts.active30Days || 0, style: 3 }],
              ['Have signed in at least once', { value: counts.everLoggedIn || 0, style: 3 }],
              ['Never signed in', { value: counts.neverLoggedIn || 0, style: 3 }],
              ['Total sign-ins recorded', { value: counts.totalLogins || 0, style: 3 }],
            ],
          },
        ],
        `customers-${exportDateSlug()}`
      );

      setNotice({ tone: 'success', message: `Exported ${rows.length} customers.` });
    } catch (requestError) {
      setNotice({ tone: 'error', message: toApiError(requestError).message });
    } finally {
      setExporting(false);
    }
  }

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <PageHeader title={PAGE_TITLE} description="Everyone registered in the mobile app." />
        <SectionSpinner label="Loading customers" />
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="space-y-6">
        <PageHeader title={PAGE_TITLE} />
        <ErrorState message={error.message} onRetry={load} />
      </div>
    );
  }

  const counts = data?.counts || {};
  const rows = data?.items || [];
  const filterSummary = describeFilter(query);

  return (
    <div className="space-y-6">
      <PageHeader
        title={PAGE_TITLE}
        description="Everyone registered in the mobile app, what they have booked, and whether they are still using it."
        action={
          <Button
            variant="secondary"
            onClick={exportAll}
            loading={exporting}
            loadingLabel="Exporting"
            disabled={!counts.total}
          >
            Export to Excel
          </Button>
        }
      />

      {notice ? (
        <Alert tone={notice.tone} onDismiss={() => setNotice(null)}>
          {notice.message}
        </Alert>
      ) : null}

      {/* --- The register at a glance ------------------------------------ */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile
          label="Total customers"
          value={formatNumber(counts.total)}
          hint={
            counts.newToday
              ? `${formatNumber(counts.newToday)} registered today`
              : 'Registered accounts'
          }
          loading={loading && !data}
          icon={<IconUsers className="h-5 w-5" />}
        />
        <StatTile
          label="Active accounts"
          value={formatNumber(counts.active)}
          hint="Not blocked"
          tone="green"
          loading={loading && !data}
        />
        <StatTile
          label="Active in 7 days"
          value={formatNumber(counts.active7Days)}
          hint="Signed in this week"
          tone="brand"
          loading={loading && !data}
        />
        <StatTile
          label="Never signed in"
          value={formatNumber(counts.neverLoggedIn)}
          hint="Registered but never opened a session"
          tone={counts.neverLoggedIn ? 'amber' : 'slate'}
          loading={loading && !data}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile
          label="New this week"
          value={formatNumber(counts.new7Days)}
          hint="Registered in the last 7 days"
          loading={loading && !data}
        />
        <StatTile
          label="New this month"
          value={formatNumber(counts.new30Days)}
          hint="Registered in the last 30 days"
          loading={loading && !data}
        />
        <StatTile
          label="Blocked"
          value={formatNumber(counts.suspended)}
          hint="Cannot use the app"
          tone={counts.suspended ? 'amber' : 'slate'}
          loading={loading && !data}
        />
        <StatTile
          label="Deletion requested"
          value={formatNumber(counts.deletionRequested)}
          hint="Asked for their account to be removed"
          tone={counts.deletionRequested ? 'amber' : 'slate'}
          loading={loading && !data}
        />
      </div>

      {/* --- The register ------------------------------------------------ */}
      <Card padded={false}>
        <div className="border-b border-slate-200 p-5">
          <CardHeader
            title="Customer details"
            description="Name, mobile number, email address, when they registered, and what they have booked."
          />

          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <TextField
              label="Search"
              placeholder="Name, mobile or email"
              value={searchText}
              onChange={(event) => setSearchText(event.target.value)}
            />
            <SelectField
              label="Account status"
              value={params.get('status') || ''}
              onChange={(event) => setFilter({ status: event.target.value })}
            >
              <option value="">All statuses</option>
              {Object.values(CUSTOMER_STATUS).map((status) => (
                <option key={status} value={status}>
                  {CUSTOMER_STATUS_LABELS[status]}
                </option>
              ))}
            </SelectField>
            <SelectField
              label="App usage"
              hint="Based on the last sign-in"
              value={
                params.get('neverLoggedIn') === 'true' ? 'never' : params.get('activeWithin') || ''
              }
              onChange={(event) => {
                const value = event.target.value;
                // The two are mutually exclusive, and the API rejects both at
                // once, so selecting one always clears the other.
                if (value === 'never') setFilter({ neverLoggedIn: 'true', activeWithin: '' });
                else setFilter({ activeWithin: value, neverLoggedIn: '' });
              }}
            >
              <option value="">Any</option>
              <option value="1">Signed in today</option>
              <option value="7">Active in last 7 days</option>
              <option value="30">Active in last 30 days</option>
              <option value="90">Active in last 90 days</option>
              <option value="never">Never signed in</option>
            </SelectField>
            <SelectField
              label="Sort by"
              value={`${params.get('sortBy') || 'createdAt'}:${params.get('sortDir') || 'desc'}`}
              onChange={(event) => {
                const [sortBy, sortDir] = event.target.value.split(':');
                setFilter({ sortBy, sortDir });
              }}
            >
              <option value="createdAt:desc">Newest registration first</option>
              <option value="createdAt:asc">Oldest registration first</option>
              <option value="lastLoginAt:desc">Most recently active</option>
              <option value="loginCount:desc">Most sign-ins</option>
              <option value="fullName:asc">Name A-Z</option>
            </SelectField>
          </div>

          {filterSummary ? (
            <p className="mt-3 text-xs text-slate-500">
              {formatNumber(counts.matching)} of {formatNumber(counts.total)} customers match:{' '}
              <span className="font-medium text-slate-700">{filterSummary}</span>
              {'. '}
              <button
                type="button"
                className="font-semibold text-brand-700 hover:underline"
                onClick={() => {
                  setSearchText('');
                  setParams(new URLSearchParams(), { replace: true });
                }}
              >
                Clear filters
              </button>
            </p>
          ) : null}
        </div>

        {rows.length ? (
          <div className="overflow-x-auto">
            <table className="admin-table min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-semibold">Customer</th>
                  <th className="px-5 py-3 font-semibold">Contact</th>
                  <th className="px-5 py-3 font-semibold">Registered</th>
                  <th className="px-5 py-3 font-semibold">Last active</th>
                  <th className="px-5 py-3 font-semibold">Bookings</th>
                  <th className="px-5 py-3 font-semibold">Status</th>
                  <th className="px-5 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((row) => (
                  <CustomerRow
                    key={row.id}
                    row={row}
                    busy={busyId === row.id}
                    onOpen={() => setOpenCustomerId(row.id)}
                    onStatus={(status) => changeStatus(row, status)}
                  />
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            title={counts.total ? 'No customers match these filters' : 'No customers yet'}
            description={
              counts.total
                ? 'Try clearing the search or widening the usage filter.'
                : 'Customers appear here as soon as somebody registers in the mobile app.'
            }
          />
        )}

        {data?.pagination ? (
          <Pagination
            page={data.pagination.page}
            limit={data.pagination.limit}
            total={data.pagination.total}
            hasMore={data.pagination.page < data.pagination.totalPages}
            onPage={(page) => setFilter({ page })}
            busy={loading}
          />
        ) : null}
      </Card>

      {openCustomerId ? (
        <CustomerDetailPanel
          customerId={openCustomerId}
          onClose={() => setOpenCustomerId(null)}
          onChanged={() => {
            setOpenCustomerId(null);
            load();
          }}
        />
      ) : null}
    </div>
  );
}

/** A sentence describing the active filters, for the summary line and the export. */
function describeFilter(query) {
  const parts = [];
  if (query.search) parts.push(`matching "${query.search}"`);
  if (query.status) parts.push(CUSTOMER_STATUS_LABELS[query.status]?.toLowerCase() || query.status);
  if (query.activeWithin) {
    parts.push(
      query.activeWithin === '1'
        ? 'signed in today'
        : `active in the last ${query.activeWithin} days`
    );
  }
  if (query.neverLoggedIn) parts.push('never signed in');
  return parts.join(', ');
}

function CustomerRow({ row, busy, onOpen, onStatus }) {
  const isBlocked = row.status === CUSTOMER_STATUS.SUSPENDED;

  return (
    <tr className={busy ? 'opacity-60' : undefined}>
      <td className="px-5 py-3.5">
        <button
          type="button"
          onClick={onOpen}
          className="text-left font-medium text-navy hover:text-brand-700 hover:underline"
        >
          {row.fullName}
        </button>
        <p className="mt-0.5 text-xs text-slate-500">
          {formatNumber(row.loginCount)} sign-in{row.loginCount === 1 ? '' : 's'}
          {row.savedAddressCount
            ? ` · ${row.savedAddressCount} saved address${row.savedAddressCount === 1 ? '' : 'es'}`
            : ''}
        </p>
      </td>

      <td className="px-5 py-3.5">
        <p className="text-slate-700">{row.phone || <span className="text-slate-400">No mobile number</span>}</p>
        <p className="mt-0.5 text-xs text-slate-500">
          {row.email || <span className="text-slate-400">No email address</span>}
        </p>
        {/*
          Verification is shown only when something is unverified. A green
          "verified" tick on every row is noise; a warning on the one row that
          needs attention is a signal.
        */}
        {!row.phoneVerified && row.phone ? (
          <p className="mt-1 text-xs text-amber-700">Mobile not verified</p>
        ) : null}
      </td>

      <td className="px-5 py-3.5 text-slate-600">
        <p>{formatDate(row.registeredAt)}</p>
        <p className="mt-0.5 text-xs text-slate-400">{formatRelative(row.registeredAt)}</p>
      </td>

      <td className="px-5 py-3.5">
        {row.hasSignedIn ? (
          <>
            <p className="text-slate-700">{formatRelative(row.lastLoginAt)}</p>
            <p className="mt-0.5 text-xs text-slate-400">{formatDateTime(row.lastLoginAt)}</p>
          </>
        ) : (
          <Badge tone="amber">Never signed in</Badge>
        )}
      </td>

      <td className="px-5 py-3.5 text-slate-600">
        <p className="font-medium text-slate-800">{formatNumber(row.bookings.total)}</p>
        <p className="mt-0.5 text-xs text-slate-500">
          {formatNumber(row.bookings.completed)} completed
          {row.bookings.totalSpend ? ` · ${formatMoney(row.bookings.totalSpend)}` : ''}
        </p>
      </td>

      <td className="px-5 py-3.5">
        <Badge tone={CUSTOMER_STATUS_TONE[row.status] || 'slate'}>
          {CUSTOMER_STATUS_LABELS[row.status] || row.status}
        </Badge>
        {row.deletionRequestedAt ? (
          <p className="mt-1 text-xs text-amber-700">
            Asked {formatRelative(row.deletionRequestedAt)}
          </p>
        ) : null}
      </td>

      <td className="px-5 py-3.5">
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button size="sm" variant="ghost" onClick={onOpen}>
            View
          </Button>
          <Button
            size="sm"
            variant={isBlocked ? 'primary' : 'secondary'}
            loading={busy}
            loadingLabel="Saving"
            onClick={() =>
              onStatus(isBlocked ? CUSTOMER_STATUS.ACTIVE : CUSTOMER_STATUS.SUSPENDED)
            }
          >
            {isBlocked ? 'Unblock' : 'Block'}
          </Button>
        </div>
      </td>
    </tr>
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
