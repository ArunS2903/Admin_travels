import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Card, CardHeader, PageHeader, StatTile } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Pagination } from '../../components/ui/Pagination';
import { SelectField, TextField } from '../../components/ui/Field';
import { Alert, Badge, EmptyState, ErrorState } from '../../components/ui/Feedback';
import { SectionSpinner } from '../../components/ui/Spinner';
import { AdminAuditLog } from './AdminAuditLog';
import { useAuth } from '../../auth/AuthContext';
import { api, toApiError, unwrap } from '../../lib/api';
import { formatDate, formatDateTime, formatNumber, formatRelative } from '../../lib/format';
import {
  ADMIN_ROLE,
  ADMIN_ROLE_LABELS,
  ADMIN_STATUS,
  ADMIN_STATUS_LABELS,
  ADMIN_STATUS_TONE,
} from '../../lib/constants';

/**
 * Admin Users: who may use this panel, and who has been approved to join.
 *
 * Two tables, and the split is the point
 * --------------------------------------
 * "Invitations" are email addresses a super admin has approved. An address on
 * that list - and only an address on that list - is offered the "Create one"
 * link on the sign-in page. "Accounts" are the people who have actually
 * signed up. Approving an address and approving an account are different
 * decisions taken at different times, which is why they are not one table:
 * an invitation grants permission to *apply*, and a pending account is an
 * application waiting on a second decision.
 *
 * Nothing here can lock the operator out. The backend refuses to block,
 * demote or delete the last active super admin, and refuses to let anyone act
 * on their own account; this page simply does not offer those buttons, so the
 * refusal is rarely reached.
 *
 * Beneath the two tables sits the admin activity log - every privileged action
 * taken in the panel. It is here rather than on the Activity Logs page because
 * that page is about customer usage and is readable by any admin, while a
 * record of colleagues' actions is super-admin only. The two logs are also
 * different collections for that reason.
 */
export function AdminUsersPage() {
  const { admin: currentAdmin } = useAuth();
  const [params, setParams] = useSearchParams();

  const [accounts, setAccounts] = useState(null);
  const [invites, setInvites] = useState(null);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [busyId, setBusyId] = useState(null);

  const [searchText, setSearchText] = useState(params.get('search') || '');

  const query = useMemo(() => {
    const search = (params.get('search') || '').trim();
    const status = params.get('status');
    const role = params.get('role');

    return {
      page: Number(params.get('page')) || 1,
      limit: Number(params.get('limit')) || 20,
      ...(search ? { search } : {}),
      ...(status ? { status } : {}),
      ...(role ? { role } : {}),
    };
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
      // All three in parallel: they are independent, and loading them one
      // after the other would treble the time the page spends empty.
      const [accountsData, invitesData, statsData] = await Promise.all([
        api.get('/admin/users', { params: query }).then(unwrap),
        api.get('/admin/users/invites', { params: { limit: 50 } }).then(unwrap),
        api.get('/admin/users/stats').then(unwrap),
      ]);
      setAccounts(accountsData);
      setInvites(invitesData);
      setStats(statsData);
    } catch (requestError) {
      setError(toApiError(requestError));
    } finally {
      setLoading(false);
    }
  }, [query]);

  useEffect(() => {
    load();
  }, [load]);

  /**
   * Runs one action against one row.
   *
   * Reloads both tables afterwards rather than patching the row in place.
   * These actions change each other's data - deleting an account re-opens its
   * invitation, revoking an invitation removes an unverified sign-up - and a
   * local patch would leave the other table stale and contradicting this one.
   */
  async function run(id, request, successMessage) {
    setBusyId(id);
    setNotice(null);
    try {
      await request();
      setNotice({ tone: 'success', message: successMessage });
      await load();
    } catch (requestError) {
      const apiError = toApiError(requestError);
      setNotice({ tone: 'error', message: apiError.message });
    } finally {
      setBusyId(null);
    }
  }

  if (loading && !accounts) {
    return (
      <div className="space-y-6">
        <PageHeader title="Admin Users" description="Who may use this panel." />
        <SectionSpinner label="Loading admin users" />
      </div>
    );
  }

  if (error && !accounts) {
    return (
      <div className="space-y-6">
        <PageHeader title="Admin Users" />
        <ErrorState message={error.message} onRetry={load} />
      </div>
    );
  }

  const counts = accounts?.counts || {};

  return (
    <div className="space-y-6">
      <PageHeader
        title="Admin Users"
        description="Approve email addresses to create accounts, then approve, block or remove the accounts themselves."
      />

      {notice ? (
        <Alert tone={notice.tone} onDismiss={() => setNotice(null)}>
          {notice.message}
        </Alert>
      ) : null}

      {/*
        Two rows: what the accounts are, then how they are being used. The
        first row's "Inactive" is pending plus blocked - every account that
        exists but cannot reach the panel - and the two are broken out beside
        it, because a pending account needs a decision while a blocked one has
        already had one.
      */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile
          label="Total admin users"
          value={formatNumber(stats?.total ?? counts.total)}
          hint={
            stats
              ? `${formatNumber(stats.byRole.superAdmin)} super admin${
                  stats.byRole.superAdmin === 1 ? '' : 's'
                }, ${formatNumber(stats.byRole.admin)} admin${stats.byRole.admin === 1 ? '' : 's'}`
              : 'Registered accounts'
          }
          loading={loading && !stats}
        />
        <StatTile
          label="Active admins"
          value={formatNumber(stats?.active ?? counts.active)}
          hint="Can sign in now"
          tone="green"
          loading={loading && !stats}
        />
        <StatTile
          label="Inactive admins"
          value={formatNumber(stats?.inactive ?? 0)}
          hint={
            stats
              ? `${formatNumber(stats.pending)} awaiting approval, ${formatNumber(
                  stats.blocked
                )} blocked`
              : 'Pending or blocked'
          }
          tone={stats?.inactive ? 'amber' : 'slate'}
          loading={loading && !stats}
        />
        <StatTile
          label="Open invitations"
          value={formatNumber(invites?.counts?.pending ?? 0)}
          hint="Addresses that may sign up"
          loading={loading && !invites}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile
          label="Awaiting approval"
          value={formatNumber(stats?.pending ?? counts.pending)}
          hint={stats?.pending ? 'Needs a decision' : 'Nothing waiting'}
          tone={stats?.pending ? 'amber' : 'slate'}
          loading={loading && !stats}
        />
        <StatTile
          label="Signed in today"
          value={formatNumber(stats?.signedInToday ?? 0)}
          hint={`${formatNumber(stats?.signedIn7Days ?? 0)} in the last 7 days`}
          loading={loading && !stats}
        />
        <StatTile
          label="Never signed in"
          value={formatNumber(stats?.neverSignedIn ?? 0)}
          hint="Accounts that have never opened a session"
          tone={stats?.neverSignedIn ? 'amber' : 'slate'}
          loading={loading && !stats}
        />
        <StatTile
          label="No mobile number"
          value={formatNumber(stats?.withoutPhone ?? 0)}
          hint={
            stats?.lockedOut
              ? `${formatNumber(stats.lockedOut)} locked out by failed sign-ins`
              : 'Admins with no contact number on file'
          }
          tone={stats?.withoutPhone ? 'amber' : 'slate'}
          loading={loading && !stats}
        />
      </div>

      <InviteSection
        invites={invites}
        busyId={busyId}
        onCreated={(message) => {
          setNotice({ tone: 'success', message });
          load();
        }}
        onError={(message) => setNotice({ tone: 'error', message })}
        onRevoke={(invite) =>
          run(
            invite.id,
            () => api.delete(`/admin/users/invites/${invite.id}`),
            `${invite.email} can no longer create an admin account.`
          )
        }
      />

      {/* --- Accounts --------------------------------------------------- */}
      <Card padded={false}>
        <div className="border-b border-slate-200 p-5">
          <CardHeader
            title="Accounts"
            description="People who have signed up. A pending account cannot sign in until it is approved."
          />

          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <TextField
              label="Search"
              placeholder="Name, username or email"
              value={searchText}
              onChange={(event) => setSearchText(event.target.value)}
            />
            <SelectField
              label="Status"
              value={query.status}
              onChange={(event) => setFilter({ status: event.target.value })}
            >
              <option value="">All statuses</option>
              {Object.values(ADMIN_STATUS).map((status) => (
                <option key={status} value={status}>
                  {ADMIN_STATUS_LABELS[status]}
                </option>
              ))}
            </SelectField>
            <SelectField
              label="Role"
              value={query.role}
              onChange={(event) => setFilter({ role: event.target.value })}
            >
              <option value="">All roles</option>
              {Object.values(ADMIN_ROLE).map((role) => (
                <option key={role} value={role}>
                  {ADMIN_ROLE_LABELS[role]}
                </option>
              ))}
            </SelectField>
          </div>
        </div>

        {accounts?.items?.length ? (
          <div className="overflow-x-auto">
            <table className="admin-table min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-semibold">Person</th>
                  <th className="px-5 py-3 font-semibold">Mobile</th>
                  <th className="px-5 py-3 font-semibold">Role</th>
                  <th className="px-5 py-3 font-semibold">Status</th>
                  <th className="px-5 py-3 font-semibold">Registered</th>
                  <th className="px-5 py-3 font-semibold">Last signed in</th>
                  <th className="px-5 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {accounts.items.map((row) => (
                  <AccountRow
                    key={row.id}
                    row={row}
                    isSelf={row.id === currentAdmin?.id}
                    busy={busyId === row.id}
                    onStatus={(status, message) =>
                      run(
                        row.id,
                        () => api.patch(`/admin/users/${row.id}/status`, { status }),
                        message
                      )
                    }
                    onRole={(role) =>
                      run(
                        row.id,
                        () => api.patch(`/admin/users/${row.id}/role`, { role }),
                        `${row.username} is now ${ADMIN_ROLE_LABELS[role].toLowerCase()}.`
                      )
                    }
                    onContact={(phone) =>
                      run(
                        row.id,
                        () => api.patch(`/admin/users/${row.id}/contact`, { phone }),
                        phone
                          ? `Mobile number saved for ${row.username}.`
                          : `Mobile number removed from ${row.username}.`
                      )
                    }
                    onDelete={() =>
                      run(
                        row.id,
                        () => api.delete(`/admin/users/${row.id}`),
                        `${row.username} was deleted.`
                      )
                    }
                  />
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            title="No admin accounts match"
            description="Try clearing the filters, or invite an email address above."
          />
        )}

        {accounts?.pagination ? (
          <div className="border-t border-slate-200 p-4">
            <Pagination
              page={accounts.pagination.page}
              limit={accounts.pagination.limit}
              total={accounts.pagination.total}
              hasMore={accounts.pagination.page < accounts.pagination.totalPages}
              onPage={(page) => setFilter({ page })}
              busy={loading}
            />
          </div>
        ) : null}
      </Card>

      <AdminAuditLog />
    </div>
  );
}

/** The invitation form and the list of addresses already approved. */
function InviteSection({ invites, busyId, onCreated, onError, onRevoke }) {
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState(ADMIN_ROLE.ADMIN);
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [fieldError, setFieldError] = useState(null);

  async function submit(event) {
    event.preventDefault();
    setFieldError(null);

    const address = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(address)) {
      setFieldError('Enter a valid email address.');
      return;
    }

    setSubmitting(true);
    try {
      const data = unwrap(
        await api.post('/admin/users/invites', {
          email: address,
          role,
          ...(name.trim() ? { name: name.trim() } : {}),
          ...(note.trim() ? { note: note.trim() } : {}),
        })
      );

      setEmail('');
      setName('');
      setNote('');
      onCreated(
        data.emailSent
          ? `${address} can now create an admin account. We have emailed them the details.`
          : `${address} can now create an admin account. The invitation email could not be sent, so tell them directly.`
      );
    } catch (requestError) {
      const apiError = toApiError(requestError);
      if (apiError.fields?.email) setFieldError(apiError.fields.email);
      else onError(apiError.message);
    } finally {
      setSubmitting(false);
    }
  }

  const rows = invites?.items || [];
  const environmentAllowList = invites?.environmentAllowList || [];

  return (
    <Card>
      <CardHeader
        title="Create a new user"
        description="Approve an email address. That address - and no other - is then offered the Create one option on the sign-in page."
      />

      <form onSubmit={submit} className="mt-4 grid gap-3 lg:grid-cols-4 lg:items-end">
        <TextField
          label="Email address"
          type="email"
          autoComplete="off"
          placeholder="colleague@example.com"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          error={fieldError}
          disabled={submitting}
        />
        <TextField
          label="Name"
          hint="Optional"
          placeholder="Who this is"
          value={name}
          onChange={(event) => setName(event.target.value)}
          disabled={submitting}
        />
        <SelectField
          label="Role"
          value={role}
          onChange={(event) => setRole(event.target.value)}
          disabled={submitting}
        >
          {Object.values(ADMIN_ROLE).map((value) => (
            <option key={value} value={value}>
              {ADMIN_ROLE_LABELS[value]}
            </option>
          ))}
        </SelectField>
        <Button type="submit" loading={submitting} loadingLabel="Approving">
          Approve address
        </Button>
      </form>

      <div className="mt-3">
        <TextField
          label="Note"
          hint="Optional. Included in the invitation email."
          placeholder="Why this person needs access"
          value={note}
          onChange={(event) => setNote(event.target.value)}
          disabled={submitting}
        />
      </div>

      <p className="mt-3 text-xs text-slate-500">
        Approving an address lets that person start a sign-up. They still have to verify
        their email with a code, and their account still needs approving below before they
        can sign in.
      </p>

      {/* --- Existing invitations ---------------------------------------- */}
      {rows.length ? (
        <ul className="mt-5 divide-y divide-slate-100 border-t border-slate-200">
          {rows.map((invite) => (
            <li key={invite.id} className="flex flex-wrap items-center gap-3 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-slate-800">{invite.email}</p>
                <p className="mt-0.5 text-xs text-slate-500">
                  {invite.name ? `${invite.name} · ` : ''}
                  {ADMIN_ROLE_LABELS[invite.role]} · invited{' '}
                  {formatRelative(invite.invitedAt)}
                  {invite.invitedBy ? ` by ${invite.invitedBy}` : ''}
                </p>
              </div>

              <InviteStatusBadge invite={invite} />

              {invite.status === 'pending' ? (
                <Button
                  variant="ghost"
                  size="sm"
                  loading={busyId === invite.id}
                  loadingLabel="Revoking"
                  onClick={() => onRevoke(invite)}
                >
                  Revoke
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-5 border-t border-slate-200 pt-4 text-sm text-slate-500">
          No addresses have been approved yet.
        </p>
      )}

      {environmentAllowList.length ? (
        <div className="mt-4 rounded-lg bg-slate-50 p-3 text-xs text-slate-600 ring-1 ring-inset ring-slate-200">
          <p className="font-semibold text-slate-700">Also allowed by the server configuration</p>
          <p className="mt-1">
            {environmentAllowList.join(', ')} — set in <code>ADMIN_ALLOWED_EMAILS</code>. These
            cannot be revoked here; change the server&rsquo;s environment file instead.
          </p>
        </div>
      ) : null}
    </Card>
  );
}

function InviteStatusBadge({ invite }) {
  if (invite.status === 'registered') return <Badge tone="green">Account created</Badge>;
  if (invite.status === 'revoked') return <Badge tone="slate">Revoked</Badge>;
  if (invite.expired) return <Badge tone="amber">Expired</Badge>;
  return <Badge tone="brand">Awaiting sign-up</Badge>;
}

function AccountRow({ row, isSelf, busy, onStatus, onRole, onContact, onDelete }) {
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [editingPhone, setEditingPhone] = useState(false);
  const [phoneDraft, setPhoneDraft] = useState(row.phone || '');

  const isPending = row.status === ADMIN_STATUS.PENDING;
  const isBlocked = row.status === ADMIN_STATUS.BLOCKED;

  function savePhone() {
    const trimmed = phoneDraft.trim();
    // An emptied box means "remove the number", which the API takes as null.
    onContact(trimmed === '' ? null : trimmed);
    setEditingPhone(false);
  }

  return (
    <tr className={busy ? 'opacity-60' : undefined}>
      <td className="px-5 py-3.5">
        <p className="font-medium text-slate-800">
          {row.name}
          {isSelf ? <span className="ml-2 text-xs text-slate-400">(you)</span> : null}
        </p>
        <p className="mt-0.5 text-xs text-slate-500">
          {row.username} · {row.email}
        </p>
        {!row.isEmailVerified ? (
          <p className="mt-1 text-xs text-amber-700">Email not verified yet</p>
        ) : null}
      </td>

      {/*
        The mobile number. It is a contact detail, not a credential - nothing is
        sent to it and no sign-in uses it - so it is editable in place by any
        super admin, including on their own row, and the column says "Mobile"
        rather than implying it has been verified.
      */}
      <td className="px-5 py-3.5">
        {editingPhone ? (
          <div className="flex items-center gap-1.5">
            <input
              type="tel"
              value={phoneDraft}
              onChange={(event) => setPhoneDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') savePhone();
                if (event.key === 'Escape') {
                  setPhoneDraft(row.phone || '');
                  setEditingPhone(false);
                }
              }}
              placeholder="+919876543210"
              className="w-36 rounded-lg border-0 px-2 py-1 text-sm text-slate-900 ring-1 ring-inset ring-brand-200 placeholder:text-slate-400 focus:ring-2 focus:ring-inset focus:ring-brand-500"
              aria-label={`Mobile number for ${row.username}`}
            />
            <button
              type="button"
              onClick={savePhone}
              className="rounded-lg px-1.5 py-1 text-xs font-semibold text-brand-700 hover:bg-brand-50"
            >
              Save
            </button>
            <button
              type="button"
              onClick={() => {
                setPhoneDraft(row.phone || '');
                setEditingPhone(false);
              }}
              className="rounded-lg px-1.5 py-1 text-xs text-slate-500 hover:bg-slate-100"
            >
              Cancel
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setEditingPhone(true)}
            className="text-left text-sm text-slate-700 hover:text-brand-700 hover:underline"
          >
            {row.phone || <span className="text-slate-400">Add a number</span>}
          </button>
        )}
      </td>

      <td className="px-5 py-3.5">
        <Badge tone={row.isSuperAdmin ? 'brand' : 'slate'}>
          {ADMIN_ROLE_LABELS[row.role]}
        </Badge>
      </td>

      <td className="px-5 py-3.5">
        <Badge tone={ADMIN_STATUS_TONE[row.status] || 'slate'}>
          {ADMIN_STATUS_LABELS[row.status] || row.status}
        </Badge>
        {row.approvedAt ? (
          <p className="mt-1 text-xs text-slate-400">
            Approved {formatDateTime(row.approvedAt)}
          </p>
        ) : null}
      </td>

      <td className="px-5 py-3.5 text-slate-600">
        <p>{formatDate(row.createdAt)}</p>
        <p className="mt-0.5 text-xs text-slate-400">{formatRelative(row.createdAt)}</p>
      </td>

      <td className="px-5 py-3.5 text-slate-600">
        {row.lastLoginAt ? (
          <>
            <p>{formatRelative(row.lastLoginAt)}</p>
            <p className="mt-0.5 text-xs text-slate-400">{formatDateTime(row.lastLoginAt)}</p>
          </>
        ) : (
          <Badge tone="amber">Never</Badge>
        )}
      </td>

      <td className="px-5 py-3.5">
        {/*
          A super admin cannot act on their own row. The backend refuses it
          too, but a button that always fails is worse than no button.
        */}
        {isSelf ? (
          <p className="text-right text-xs text-slate-400">Your own account</p>
        ) : (
          <div className="flex flex-wrap items-center justify-end gap-2">
            {isPending || isBlocked ? (
              <Button
                size="sm"
                loading={busy}
                loadingLabel="Saving"
                onClick={() =>
                  onStatus(
                    ADMIN_STATUS.ACTIVE,
                    isPending
                      ? `${row.username} has been approved and can now sign in.`
                      : `${row.username} has been unblocked.`
                  )
                }
              >
                {isPending ? 'Approve' : 'Unblock'}
              </Button>
            ) : (
              <Button
                size="sm"
                variant="secondary"
                loading={busy}
                loadingLabel="Saving"
                onClick={() =>
                  onStatus(
                    ADMIN_STATUS.BLOCKED,
                    `${row.username} has been blocked and signed out.`
                  )
                }
              >
                Block
              </Button>
            )}

            <Button
              size="sm"
              variant="ghost"
              loading={busy}
              loadingLabel="Saving"
              onClick={() =>
                onRole(row.isSuperAdmin ? ADMIN_ROLE.ADMIN : ADMIN_ROLE.SUPER_ADMIN)
              }
            >
              {row.isSuperAdmin ? 'Make admin' : 'Make super admin'}
            </Button>

            {confirmingDelete ? (
              <>
                <Button
                  size="sm"
                  variant="danger"
                  loading={busy}
                  loadingLabel="Deleting"
                  onClick={() => {
                    setConfirmingDelete(false);
                    onDelete();
                  }}
                >
                  Confirm delete
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setConfirmingDelete(false)}>
                  Cancel
                </Button>
              </>
            ) : (
              <Button
                size="sm"
                variant="ghost"
                className="text-red-600 hover:bg-red-50"
                onClick={() => setConfirmingDelete(true)}
              >
                Delete
              </Button>
            )}
          </div>
        )}
      </td>
    </tr>
  );
}
