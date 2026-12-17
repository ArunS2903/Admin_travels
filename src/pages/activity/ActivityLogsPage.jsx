import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Card, CardHeader, PageHeader, StatTile } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Pagination } from '../../components/ui/Pagination';
import { SelectField, TextField } from '../../components/ui/Field';
import { Alert, Badge, EmptyState, ErrorState } from '../../components/ui/Feedback';
import { SectionSpinner } from '../../components/ui/Spinner';
import { ActivityTrendChart } from '../../components/activity/ActivityTrendChart';
import { CustomerDetailPanel } from '../customers/CustomerDetailPanel';
import { api, toApiError, unwrap } from '../../lib/api';
import { formatDate, formatDateTime, formatNumber, formatRelative } from '../../lib/format';
import { downloadXlsx, sheetHeader, exportDateSlug } from '../../lib/excelExport';
import {
  ACTIVITY_ACTION,
  ACTIVITY_ACTION_LABELS,
  ACTIVITY_ACTION_TONE,
  APP_NAME,
  CUSTOMER_STATUS_LABELS,
  CUSTOMER_STATUS_TONE,
  PLATFORM_LABELS,
} from '../../lib/constants';

/**
 * Activity Logs: how many customers are using the app, who they are, and what
 * they did.
 *
 * Three things on one page, in the order an operator asks them
 * -----------------------------------------------------------
 *   1. How many are active - the cards.
 *   2. Who they are - the active customers table, which is the Customers
 *      register narrowed to recent sign-ins and sorted by last seen.
 *   3. What they did - the log.
 *
 * The cards count from each account's `lastLoginAt`, while the chart's active
 * line is counted from the log. They answer the same question over different
 * spans and can differ slightly: the field remembers only the most recent
 * sign-in, so a past day can only be reconstructed from the log, and the log
 * is best-effort. Both bases are stated on screen rather than quietly reported
 * as one number.
 */

const PAGE_TITLE = 'Activity Logs';

/** The windows the "active customers" table offers, in days. */
const WINDOW_OPTIONS = [
  { value: '1', label: 'Signed in today' },
  { value: '7', label: 'Active in last 7 days' },
  { value: '30', label: 'Active in last 30 days' },
  { value: '90', label: 'Active in last 90 days' },
];

export function ActivityLogsPage() {
  const [params, setParams] = useSearchParams();

  const [stats, setStats] = useState(null);
  const [statsLoading, setStatsLoading] = useState(true);
  const [statsError, setStatsError] = useState(null);

  const [activeCustomers, setActiveCustomers] = useState(null);
  const [activeLoading, setActiveLoading] = useState(true);

  const [logs, setLogs] = useState(null);
  const [logsLoading, setLogsLoading] = useState(true);
  const [logsError, setLogsError] = useState(null);

  const [notice, setNotice] = useState(null);
  const [exporting, setExporting] = useState(false);
  const [openCustomerId, setOpenCustomerId] = useState(null);

  const [searchText, setSearchText] = useState(params.get('search') || '');

  const chartDays = Number(params.get('days')) || 30;
  const activeWindow = params.get('window') || '7';

  const logQuery = useMemo(() => {
    const next = {
      page: Number(params.get('page')) || 1,
      limit: Number(params.get('limit')) || 25,
    };
    if (params.get('search')) next.search = params.get('search');
    if (params.get('action')) next.action = params.get('action');
    if (params.get('customerId')) next.customerId = params.get('customerId');
    if (params.get('from')) next.from = params.get('from');
    if (params.get('to')) next.to = params.get('to');
    return next;
  }, [params]);

  const setFilter = useCallback(
    (patch) => {
      const next = new URLSearchParams(params);
      for (const [key, value] of Object.entries(patch)) {
        if (value === '' || value == null) next.delete(key);
        else next.set(key, String(value));
      }
      if (!('page' in patch)) next.delete('page');
      setParams(next, { replace: true });
    },
    [params, setParams]
  );

  useEffect(() => {
    const current = params.get('search') || '';
    if (searchText === current) return undefined;
    const timer = setTimeout(() => setFilter({ search: searchText }), 350);
    return () => clearTimeout(timer);
  }, [searchText, params, setFilter]);

  const loadStats = useCallback(async () => {
    setStatsLoading(true);
    setStatsError(null);
    try {
      setStats(unwrap(await api.get('/admin/activity/stats', { params: { days: chartDays } })));
    } catch (requestError) {
      setStatsError(toApiError(requestError));
    } finally {
      setStatsLoading(false);
    }
  }, [chartDays]);

  /**
   * The active customers table is the Customers endpoint, filtered.
   *
   * Reusing it rather than adding a second list endpoint keeps one definition
   * of a customer row: the columns, the booking totals and the sign-in
   * correction are computed in one place, so this table and the Customers page
   * can never disagree about the same person.
   */
  const loadActive = useCallback(async () => {
    setActiveLoading(true);
    try {
      setActiveCustomers(
        unwrap(
          await api.get('/admin/customers', {
            params: {
              activeWithin: activeWindow,
              sortBy: 'lastLoginAt',
              sortDir: 'desc',
              limit: 10,
            },
          })
        )
      );
    } catch {
      // Non-fatal: the cards and the log still carry the page. A failure here
      // leaves the section showing its own empty state rather than replacing
      // the whole page with an error.
      setActiveCustomers(null);
    } finally {
      setActiveLoading(false);
    }
  }, [activeWindow]);

  const loadLogs = useCallback(async () => {
    setLogsLoading(true);
    setLogsError(null);
    try {
      setLogs(unwrap(await api.get('/admin/activity', { params: logQuery })));
    } catch (requestError) {
      setLogsError(toApiError(requestError));
    } finally {
      setLogsLoading(false);
    }
  }, [logQuery]);

  useEffect(() => {
    loadStats();
  }, [loadStats]);
  useEffect(() => {
    loadActive();
  }, [loadActive]);
  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  async function exportLogs() {
    setExporting(true);
    setNotice(null);
    try {
      const rows = [];
      let page = 1;
      let totalPages = 1;

      do {
        const batch = unwrap(
          await api.get('/admin/activity', { params: { ...logQuery, page, limit: 100 } })
        );
        rows.push(...batch.items);
        totalPages = batch.pagination.totalPages;
        page += 1;
      } while (page <= totalPages && page <= 100);

      downloadXlsx(
        [
          {
            name: 'Activity Log',
            rows: [
              [{ value: `${APP_NAME} - Customer Activity Log`, style: 2 }],
              ['Generated at', formatDateTime(new Date())],
              ['Rows exported', { value: rows.length, style: 3 }],
              [],
              sheetHeader([
                'When',
                'Customer',
                'Mobile number',
                'Email address',
                'Action',
                'Platform',
                'IP address',
                'Details',
              ]),
              ...rows.map((row) => [
                formatDateTime(row.createdAt),
                row.customer.name || '(account deleted)',
                row.customer.phone || '-',
                row.customer.email || '-',
                ACTIVITY_ACTION_LABELS[row.action] || row.action,
                PLATFORM_LABELS[row.platform] || row.platform,
                row.ip || '-',
                describeMetadata(row.metadata) || '-',
              ]),
            ],
          },
          {
            name: 'Usage Summary',
            rows: [
              [{ value: 'Customer Usage', style: 2 }],
              ['Generated at', formatDateTime(new Date())],
              ['Basis', 'Active counts come from each account’s last sign-in'],
              [],
              sheetHeader(['Measure', 'Customers']),
              ['Total registered', { value: stats?.customers?.total || 0, style: 5 }],
              ['Active accounts (not blocked)', { value: stats?.customers?.active || 0, style: 3 }],
              ['Signed in today', { value: stats?.activeCustomers?.today || 0, style: 3 }],
              ['Active in last 7 days', { value: stats?.activeCustomers?.last7Days || 0, style: 3 }],
              ['Active in last 30 days', { value: stats?.activeCustomers?.last30Days || 0, style: 3 }],
              ['Have signed in at least once', { value: stats?.activeCustomers?.everSignedIn || 0, style: 3 }],
              ['Never signed in', { value: stats?.activeCustomers?.neverSignedIn || 0, style: 3 }],
              [],
              sheetHeader(['Day', 'Active customers', 'New registrations', 'Sign-ins', 'Bookings']),
              ...(stats?.series || []).map((point) => [
                point.date,
                { value: point.activeCustomers, style: 3 },
                { value: point.signups, style: 3 },
                { value: point.logins, style: 3 },
                { value: point.bookings, style: 3 },
              ]),
            ],
          },
        ],
        `activity-log-${exportDateSlug()}`
      );

      setNotice({ tone: 'success', message: `Exported ${rows.length} log entries.` });
    } catch (requestError) {
      setNotice({ tone: 'error', message: toApiError(requestError).message });
    } finally {
      setExporting(false);
    }
  }

  if (statsLoading && !stats) {
    return (
      <div className="space-y-6">
        <PageHeader title={PAGE_TITLE} description="How many customers use the app, and what they do." />
        <SectionSpinner label="Loading activity" />
      </div>
    );
  }

  if (statsError && !stats) {
    return (
      <div className="space-y-6">
        <PageHeader title={PAGE_TITLE} />
        <ErrorState message={statsError.message} onRetry={loadStats} />
      </div>
    );
  }

  const active = stats?.activeCustomers || {};
  const customers = stats?.customers || {};
  const logins = stats?.logins || {};
  const filteredCustomerId = params.get('customerId');
  const filteredCustomerName = logs?.items?.[0]?.customer?.name;

  return (
    <div className="space-y-6">
      <PageHeader
        title={PAGE_TITLE}
        description="Who is using the mobile app, when they last opened it, and everything they have done."
        action={
          <Button
            variant="secondary"
            onClick={exportLogs}
            loading={exporting}
            loadingLabel="Exporting"
            disabled={!logs?.pagination?.total}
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

      {/* --- Active customers at a glance -------------------------------- */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile
          label="Active customers today"
          value={formatNumber(active.today)}
          hint="Signed in since midnight"
          tone="green"
          loading={statsLoading && !stats}
          icon={<IconPulse className="h-5 w-5" />}
        />
        <StatTile
          label="Active in last 7 days"
          value={formatNumber(active.last7Days)}
          hint={`of ${formatNumber(customers.total)} registered`}
          tone="brand"
          loading={statsLoading && !stats}
        />
        <StatTile
          label="Active in last 30 days"
          value={formatNumber(active.last30Days)}
          hint={
            customers.total
              ? `${Math.round(((active.last30Days || 0) / customers.total) * 100)}% of all customers`
              : 'No customers yet'
          }
          loading={statsLoading && !stats}
        />
        <StatTile
          label="Never signed in"
          value={formatNumber(active.neverSignedIn)}
          hint="Registered but never opened a session"
          tone={active.neverSignedIn ? 'amber' : 'slate'}
          loading={statsLoading && !stats}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile
          label="Sign-ins today"
          value={formatNumber(logins.today)}
          hint="Sessions opened, not people"
          loading={statsLoading && !stats}
        />
        <StatTile
          label={`Sign-ins in ${chartDays} days`}
          value={formatNumber(logins.inWindow)}
          loading={statsLoading && !stats}
        />
        <StatTile
          label="New customers today"
          value={formatNumber(customers.newToday)}
          hint={`${formatNumber(customers.newInWindow)} in the last ${chartDays} days`}
          loading={statsLoading && !stats}
        />
        <StatTile
          label="Blocked accounts"
          value={formatNumber(customers.suspended)}
          hint="Cannot sign in"
          tone={customers.suspended ? 'amber' : 'slate'}
          loading={statsLoading && !stats}
        />
      </div>

      {/* --- The chart ---------------------------------------------------- */}
      <Card>
        <CardHeader
          title="Daily activity"
          description="Distinct customers seen in the log each day, against registrations. Sign-ins and bookings are in the tooltip."
          action={
            <SelectField
              label=""
              aria-label="Chart period"
              value={String(chartDays)}
              onChange={(event) => setFilter({ days: event.target.value })}
              className="min-w-40"
            >
              <option value="7">Last 7 days</option>
              <option value="30">Last 30 days</option>
              <option value="90">Last 90 days</option>
            </SelectField>
          }
        />
        <div className="mt-4">
          <ActivityTrendChart
            series={stats?.series || []}
            loading={statsLoading}
            days={chartDays}
          />
        </div>
      </Card>

      {/* --- Who is active ------------------------------------------------ */}
      <Card padded={false}>
        <div className="border-b border-slate-200 p-5">
          <CardHeader
            title="Active customers"
            description="The customers who have opened the app most recently, newest first."
            action={
              <SelectField
                label=""
                aria-label="Active window"
                value={activeWindow}
                onChange={(event) => setFilter({ window: event.target.value })}
                className="min-w-52"
              >
                {WINDOW_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </SelectField>
            }
          />
        </div>

        {activeLoading && !activeCustomers ? (
          <SectionSpinner label="Loading active customers" />
        ) : activeCustomers?.items?.length ? (
          <>
            <div className="overflow-x-auto">
              <table className="admin-table min-w-full divide-y divide-slate-200 text-sm">
                <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-5 py-3 font-semibold">Customer</th>
                    <th className="px-5 py-3 font-semibold">Contact</th>
                    <th className="px-5 py-3 font-semibold">Last active</th>
                    <th className="px-5 py-3 font-semibold">Sign-ins</th>
                    <th className="px-5 py-3 font-semibold">Bookings</th>
                    <th className="px-5 py-3 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {activeCustomers.items.map((row) => (
                    <tr key={row.id}>
                      <td className="px-5 py-3.5">
                        <button
                          type="button"
                          onClick={() => setOpenCustomerId(row.id)}
                          className="text-left font-medium text-navy hover:text-brand-700 hover:underline"
                        >
                          {row.fullName}
                        </button>
                        <p className="mt-0.5 text-xs text-slate-400">
                          Registered {formatDate(row.registeredAt)}
                        </p>
                      </td>
                      <td className="px-5 py-3.5 text-slate-600">
                        <p>{row.phone || <span className="text-slate-400">-</span>}</p>
                        <p className="mt-0.5 text-xs text-slate-500">{row.email || '-'}</p>
                      </td>
                      <td className="px-5 py-3.5">
                        <p className="text-slate-700">{formatRelative(row.lastLoginAt)}</p>
                        <p className="mt-0.5 text-xs text-slate-400">
                          {formatDateTime(row.lastLoginAt)}
                        </p>
                      </td>
                      <td className="px-5 py-3.5 text-slate-600">
                        {formatNumber(row.loginCount)}
                      </td>
                      <td className="px-5 py-3.5 text-slate-600">
                        {formatNumber(row.bookings.total)}
                      </td>
                      <td className="px-5 py-3.5">
                        <Badge tone={CUSTOMER_STATUS_TONE[row.status] || 'slate'}>
                          {CUSTOMER_STATUS_LABELS[row.status] || row.status}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {activeCustomers.pagination.total > activeCustomers.items.length ? (
              <div className="border-t border-slate-100 px-5 py-3 text-sm text-slate-500">
                Showing the {activeCustomers.items.length} most recent of{' '}
                {formatNumber(activeCustomers.pagination.total)} active customers.{' '}
                <Link
                  to={`/customers?activeWithin=${activeWindow}&sortBy=lastLoginAt&sortDir=desc`}
                  className="font-semibold text-brand-700 hover:underline"
                >
                  See them all
                </Link>
              </div>
            ) : null}
          </>
        ) : (
          <EmptyState
            title="Nobody has been active in this period"
            description="Try a longer window, or check that customers are signing in."
          />
        )}
      </Card>

      {/* --- The log ------------------------------------------------------ */}
      <Card padded={false}>
        <div className="border-b border-slate-200 p-5">
          <CardHeader
            title="Customer activity log"
            description="Every recorded action, newest first, with the device and address it came from."
          />

          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <TextField
              label="Search"
              placeholder="Name, mobile, email or IP"
              value={searchText}
              onChange={(event) => setSearchText(event.target.value)}
            />
            <SelectField
              label="Action"
              value={params.get('action') || ''}
              onChange={(event) => setFilter({ action: event.target.value })}
            >
              <option value="">All actions</option>
              {Object.values(ACTIVITY_ACTION).map((action) => (
                <option key={action} value={action}>
                  {ACTIVITY_ACTION_LABELS[action]}
                </option>
              ))}
            </SelectField>
            <TextField
              label="From"
              type="date"
              value={params.get('from') || ''}
              onChange={(event) => setFilter({ from: event.target.value })}
            />
            <TextField
              label="To"
              type="date"
              value={params.get('to') || ''}
              onChange={(event) => setFilter({ to: event.target.value })}
            />
          </div>

          {filteredCustomerId ? (
            <p className="mt-3 text-xs text-slate-500">
              Showing one customer
              {filteredCustomerName ? `: ${filteredCustomerName}` : ''}.{' '}
              <button
                type="button"
                className="font-semibold text-brand-700 hover:underline"
                onClick={() => setFilter({ customerId: '' })}
              >
                Show everyone
              </button>
            </p>
          ) : null}

          {/*
            The breakdown describes the filtered result set, not the whole log -
            see the note at the top of the backend controller. Labelled as such
            so it is not read as a standing total.
          */}
          {logs?.breakdown?.byAction?.length ? (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="text-xs text-slate-500">In these results:</span>
              {logs.breakdown.byAction.map((entry) => (
                <Badge key={entry.action} tone={ACTIVITY_ACTION_TONE[entry.action] || 'slate'}>
                  {ACTIVITY_ACTION_LABELS[entry.action] || entry.action} ·{' '}
                  {formatNumber(entry.count)}
                </Badge>
              ))}
              {logs.breakdown.byPlatform.map((entry) => (
                <Badge key={entry.platform} tone="slate">
                  {PLATFORM_LABELS[entry.platform] || entry.platform} ·{' '}
                  {formatNumber(entry.count)}
                </Badge>
              ))}
            </div>
          ) : null}
        </div>

        {logsError ? (
          <ErrorState message={logsError.message} onRetry={loadLogs} />
        ) : logsLoading && !logs ? (
          <SectionSpinner label="Loading the log" />
        ) : logs?.items?.length ? (
          <div className="overflow-x-auto">
            <table className="admin-table min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-semibold">When</th>
                  <th className="px-5 py-3 font-semibold">Customer</th>
                  <th className="px-5 py-3 font-semibold">Action</th>
                  <th className="px-5 py-3 font-semibold">Details</th>
                  <th className="px-5 py-3 font-semibold">Device</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {logs.items.map((entry) => (
                  <tr key={entry.id}>
                    <td className="whitespace-nowrap px-5 py-3.5">
                      <p className="text-slate-700">{formatDateTime(entry.createdAt)}</p>
                      <p className="mt-0.5 text-xs text-slate-400">
                        {formatRelative(entry.createdAt)}
                      </p>
                    </td>

                    <td className="px-5 py-3.5">
                      {entry.customer.id ? (
                        <button
                          type="button"
                          onClick={() => setOpenCustomerId(entry.customer.id)}
                          className="text-left font-medium text-navy hover:text-brand-700 hover:underline"
                        >
                          {entry.customer.name || 'Unnamed customer'}
                        </button>
                      ) : (
                        /*
                          A row whose customer row is gone still reads, because
                          the name and number were copied onto the log when it
                          was written.
                        */
                        <p className="font-medium text-slate-500">
                          {entry.customer.name || 'Deleted account'}
                        </p>
                      )}
                      <p className="mt-0.5 text-xs text-slate-500">
                        {entry.customer.phone || entry.customer.email || '-'}
                      </p>
                    </td>

                    <td className="px-5 py-3.5">
                      <Badge tone={ACTIVITY_ACTION_TONE[entry.action] || 'slate'}>
                        {ACTIVITY_ACTION_LABELS[entry.action] || entry.action}
                      </Badge>
                    </td>

                    <td className="px-5 py-3.5 text-xs text-slate-500">
                      {describeMetadata(entry.metadata) || '-'}
                    </td>

                    <td className="px-5 py-3.5 text-xs text-slate-500">
                      <p>{PLATFORM_LABELS[entry.platform] || entry.platform}</p>
                      {entry.ip ? <p className="mt-0.5 font-mono">{entry.ip}</p> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            title="No activity matches these filters"
            description="Customer actions appear here as they happen in the mobile app."
          />
        )}

        {logs?.pagination ? (
          <Pagination
            page={logs.pagination.page}
            limit={logs.pagination.limit}
            total={logs.pagination.total}
            hasMore={logs.pagination.page < logs.pagination.totalPages}
            onPage={(page) => setFilter({ page })}
            busy={logsLoading}
          />
        ) : null}
      </Card>

      {openCustomerId ? (
        <CustomerDetailPanel
          customerId={openCustomerId}
          onClose={() => setOpenCustomerId(null)}
          onChanged={() => {
            setOpenCustomerId(null);
            loadStats();
            loadActive();
            loadLogs();
          }}
        />
      ) : null}
    </div>
  );
}

/**
 * Renders a log row's metadata bag as a short phrase.
 *
 * The bag is free-form by design, so this formats what it finds rather than
 * expecting a shape: the alternative is a column of raw JSON, which nobody
 * reads, or dropping the field, which loses the booking code that makes a
 * "cancelled a booking" row actionable.
 */
function describeMetadata(metadata) {
  if (!metadata || typeof metadata !== 'object') return '';

  const parts = [];
  for (const [key, value] of Object.entries(metadata)) {
    if (value === null || value === undefined || value === '') continue;
    const label = key
      .replace(/([A-Z])/g, ' $1')
      .replace(/^./, (c) => c.toUpperCase())
      .trim();

    if (Array.isArray(value)) {
      if (!value.length) continue;
      parts.push(`${label}: ${value.join(', ')}`);
    } else if (typeof value === 'boolean') {
      if (value) parts.push(label);
    } else if (typeof value === 'object') {
      continue;
    } else {
      parts.push(`${label}: ${value}`);
    }
  }

  return parts.join(' · ');
}

function IconPulse({ className }) {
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
