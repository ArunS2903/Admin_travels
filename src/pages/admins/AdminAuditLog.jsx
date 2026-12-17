import { useCallback, useEffect, useMemo, useState } from 'react';
import { Card, CardHeader } from '../../components/ui/Card';
import { Pagination } from '../../components/ui/Pagination';
import { SelectField, TextField } from '../../components/ui/Field';
import { Badge, EmptyState, ErrorState } from '../../components/ui/Feedback';
import { SectionSpinner } from '../../components/ui/Spinner';
import { api, toApiError, unwrap } from '../../lib/api';
import { formatDateTime, formatNumber, formatRelative } from '../../lib/format';
import {
  AUDIT_ACTION_GROUPS,
  AUDIT_ACTION_LABELS,
  AUDIT_ACTION_TONE,
} from '../../lib/constants';

/**
 * The admin audit trail: who did what in the panel, and from where.
 *
 * Its filters live in local state rather than the URL, unlike the accounts
 * table above it. The two sections are read independently - an operator
 * filtering the trail is not also filtering the account list - and sharing the
 * query string would have each reset the other's page on every change.
 *
 * Nothing here is editable. The backend never updates or deletes an audit row,
 * so there is deliberately no action column: a trail that can be corrected
 * from the screen it describes is not a trail.
 */
export function AdminAuditLog() {
  const [filters, setFilters] = useState({ page: 1, action: '', adminId: '', search: '' });
  const [searchText, setSearchText] = useState('');

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const query = useMemo(() => {
    const next = { page: filters.page, limit: 20 };
    if (filters.action) next.action = filters.action;
    if (filters.adminId) next.adminId = filters.adminId;
    if (filters.search) next.search = filters.search;
    return next;
  }, [filters]);

  useEffect(() => {
    const timer = setTimeout(
      () => setFilters((current) => (current.search === searchText ? current : { ...current, search: searchText, page: 1 })),
      350
    );
    return () => clearTimeout(timer);
  }, [searchText]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(unwrap(await api.get('/admin/users/audit', { params: query })));
    } catch (requestError) {
      setError(toApiError(requestError));
    } finally {
      setLoading(false);
    }
  }, [query]);

  useEffect(() => {
    load();
  }, [load]);

  function setFilter(patch) {
    setFilters((current) => ({ ...current, ...patch, ...('page' in patch ? {} : { page: 1 }) }));
  }

  return (
    <Card padded={false}>
      <div className="border-b border-slate-200 p-5">
        <CardHeader
          title="Admin activity log"
          description="Every privileged action taken in this panel, newest first. This record cannot be edited."
        />

        {/* Sign-in counts, which are the question this section is usually opened for. */}
        <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-sm">
          <span className="text-slate-600">
            <span className="font-semibold text-navy">{formatNumber(data?.logins?.today)}</span>{' '}
            admin sign-ins today
          </span>
          <span className="text-slate-600">
            <span className="font-semibold text-navy">{formatNumber(data?.logins?.last7Days)}</span>{' '}
            in the last 7 days
          </span>
          <span className="text-slate-600">
            <span className="font-semibold text-navy">{formatNumber(data?.pagination?.total)}</span>{' '}
            recorded actions
          </span>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <TextField
            label="Search"
            placeholder="Admin name or what was changed"
            value={searchText}
            onChange={(event) => setSearchText(event.target.value)}
          />
          <SelectField
            label="Action"
            value={filters.action}
            onChange={(event) => setFilter({ action: event.target.value })}
          >
            <option value="">All actions</option>
            {AUDIT_ACTION_GROUPS.map((group) => (
              <optgroup key={group.label} label={group.label}>
                {group.actions.map((action) => (
                  <option key={action} value={action}>
                    {AUDIT_ACTION_LABELS[action] || action}
                  </option>
                ))}
              </optgroup>
            ))}
          </SelectField>
          <SelectField
            label="Admin"
            hint="Only those with recorded actions"
            value={filters.adminId}
            onChange={(event) => setFilter({ adminId: event.target.value })}
          >
            <option value="">All admins</option>
            {(data?.admins || []).map((admin) => (
              <option key={admin.id} value={admin.id}>
                {admin.name || admin.username} ({formatNumber(admin.actions)})
              </option>
            ))}
          </SelectField>
        </div>

        {data?.breakdown?.byAction?.length ? (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="text-xs text-slate-500">In these results:</span>
            {data.breakdown.byAction.slice(0, 8).map((entry) => (
              <Badge key={entry.action} tone={AUDIT_ACTION_TONE[entry.action] || 'slate'}>
                {AUDIT_ACTION_LABELS[entry.action] || entry.action} · {formatNumber(entry.count)}
              </Badge>
            ))}
          </div>
        ) : null}
      </div>

      {error ? (
        <ErrorState message={error.message} onRetry={load} />
      ) : loading && !data ? (
        <SectionSpinner label="Loading the admin activity log" />
      ) : data?.items?.length ? (
        <div className="overflow-x-auto">
          <table className="admin-table min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-5 py-3 font-semibold">When</th>
                <th className="px-5 py-3 font-semibold">Admin</th>
                <th className="px-5 py-3 font-semibold">Action</th>
                <th className="px-5 py-3 font-semibold">What changed</th>
                <th className="px-5 py-3 font-semibold">From</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.items.map((entry) => (
                <tr key={entry.id}>
                  <td className="whitespace-nowrap px-5 py-3.5">
                    <p className="text-slate-700">{formatDateTime(entry.createdAt)}</p>
                    <p className="mt-0.5 text-xs text-slate-400">
                      {formatRelative(entry.createdAt)}
                    </p>
                  </td>

                  <td className="px-5 py-3.5">
                    {/*
                      The name was copied onto the row when it was written, so
                      an action still has an author after that author's account
                      has been deleted.
                    */}
                    <p className="font-medium text-slate-800">
                      {entry.admin.name || entry.admin.username || 'Removed admin'}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {entry.admin.username ? `${entry.admin.username}` : ''}
                      {entry.admin.role === 'super_admin' ? ' · super admin' : ''}
                    </p>
                  </td>

                  <td className="px-5 py-3.5">
                    <Badge tone={AUDIT_ACTION_TONE[entry.action] || 'brand'}>
                      {AUDIT_ACTION_LABELS[entry.action] || entry.action}
                    </Badge>
                  </td>

                  <td className="px-5 py-3.5">
                    {entry.target.label ? (
                      <p className="text-slate-700">{entry.target.label}</p>
                    ) : null}
                    <p className="mt-0.5 text-xs text-slate-500">
                      {describeChanges(entry.changes) || (entry.target.type || '')}
                    </p>
                  </td>

                  <td className="px-5 py-3.5 text-xs text-slate-500">
                    {entry.ip ? <span className="font-mono">{entry.ip}</span> : '-'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <EmptyState
          title="No admin actions match these filters"
          description="Approvals, blocks, bookings and fleet changes are recorded here as they happen."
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
  );
}

/**
 * Turns the `changes` bag into a phrase.
 *
 * A before/after pair is rendered as "active to blocked", which is the form
 * that explains itself; anything else is listed as `key: value`. The bag is
 * free-form, so this formats what it finds rather than assuming a shape.
 */
function describeChanges(changes) {
  if (!changes || typeof changes !== 'object') return '';

  const parts = [];
  for (const [key, value] of Object.entries(changes)) {
    if (value === null || value === undefined || value === '') continue;

    const label = key
      .replace(/([A-Z])/g, ' $1')
      .replace(/^./, (c) => c.toUpperCase())
      .trim();

    if (value && typeof value === 'object' && 'from' in value && 'to' in value) {
      parts.push(`${label}: ${value.from} to ${value.to}`);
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
