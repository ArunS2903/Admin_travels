import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import { Alert, Badge, ErrorState } from '../../components/ui/Feedback';
import { SectionSpinner } from '../../components/ui/Spinner';
import { api, toApiError, unwrap } from '../../lib/api';
import { formatDate, formatDateTime, formatMoney, formatNumber, formatRelative } from '../../lib/format';
import {
  ACTIVITY_ACTION_LABELS,
  ACTIVITY_ACTION_TONE,
  BOOKING_STATUS_TONE,
  CUSTOMER_STATUS,
  CUSTOMER_STATUS_LABELS,
  CUSTOMER_STATUS_TONE,
  PLATFORM_LABELS,
} from '../../lib/constants';

/**
 * One customer, opened over the register.
 *
 * A dialog rather than its own route because it is read beside the table: an
 * operator on the phone works down a filtered list, and a full navigation
 * would lose their place in it. Everything it shows arrives in a single
 * request, so it opens filled rather than in three stages.
 */
export function CustomerDetailPanel({ customerId, onClose, onChanged }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [saving, setSaving] = useState(false);
  const [confirmingBlock, setConfirmingBlock] = useState(false);
  const [blockReason, setBlockReason] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(unwrap(await api.get(`/admin/customers/${customerId}`)));
    } catch (requestError) {
      setError(toApiError(requestError));
    } finally {
      setLoading(false);
    }
  }, [customerId]);

  useEffect(() => {
    load();
  }, [load]);

  // Escape closes the dialog, which is what a keyboard user reaches for.
  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  async function changeStatus(status) {
    setSaving(true);
    setNotice(null);
    try {
      await api.patch(`/admin/customers/${customerId}/status`, {
        status,
        ...(status === CUSTOMER_STATUS.SUSPENDED && blockReason.trim()
          ? { reason: blockReason.trim() }
          : {}),
      });
      setConfirmingBlock(false);
      setBlockReason('');
      onChanged();
    } catch (requestError) {
      setNotice({ tone: 'error', message: toApiError(requestError).message });
      setSaving(false);
    }
  }

  const customer = data?.customer;
  const isBlocked = customer?.status === CUSTOMER_STATUS.SUSPENDED;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/50 p-4 sm:p-6">
      {/*
        The backdrop closes on click, but the panel stops the event: without
        that, a click that starts on a selected phone number and drifts onto
        the backdrop closes the panel mid-copy.
      */}
      <div className="absolute inset-0" onClick={onClose} aria-hidden="true" />

      <section
        role="dialog"
        aria-modal="true"
        aria-label="Customer details"
        className="relative my-auto w-full max-w-3xl animate-fade-in rounded-2xl bg-white shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="flex items-start justify-between gap-4 border-b border-slate-200 p-5">
          <div className="min-w-0">
            <h2 className="truncate text-lg font-bold text-navy">
              {customer?.fullName || 'Customer'}
            </h2>
            {customer ? (
              <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-slate-500">
                <Badge tone={CUSTOMER_STATUS_TONE[customer.status] || 'slate'}>
                  {CUSTOMER_STATUS_LABELS[customer.status] || customer.status}
                </Badge>
                <span>Registered {formatDate(customer.registeredAt)}</span>
              </p>
            ) : null}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="shrink-0 rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
            aria-label="Close"
          >
            <svg viewBox="0 0 20 20" fill="currentColor" className="h-5 w-5" aria-hidden="true">
              <path d="M6.3 5.2 5.2 6.3 8.9 10l-3.7 3.7 1.1 1.1L10 11.1l3.7 3.7 1.1-1.1L11.1 10l3.7-3.7-1.1-1.1L10 8.9 6.3 5.2Z" />
            </svg>
          </button>
        </header>

        {loading && !data ? (
          <SectionSpinner label="Loading customer" />
        ) : error ? (
          <ErrorState message={error.message} onRetry={load} />
        ) : (
          <div className="space-y-6 p-5">
            {notice ? (
              <Alert tone={notice.tone} onDismiss={() => setNotice(null)}>
                {notice.message}
              </Alert>
            ) : null}

            {customer.deletionRequestedAt ? (
              <Alert tone="warning" title="This customer has asked for their account to be deleted">
                Requested {formatRelative(customer.deletionRequestedAt)} on{' '}
                {formatDateTime(customer.deletionRequestedAt)}.
                {customer.deletionReason ? ` Reason given: "${customer.deletionReason}"` : ''}
              </Alert>
            ) : null}

            {/* --- Account ------------------------------------------------ */}
            <section>
              <h3 className="text-sm font-semibold text-navy">Account</h3>
              <dl className="mt-3 grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
                <Detail label="Mobile number">
                  {customer.phone || <span className="text-slate-400">Not provided</span>}
                  {customer.phone ? (
                    <VerifiedMark verified={customer.phoneVerified} />
                  ) : null}
                </Detail>
                <Detail label="Email address">
                  {customer.email || <span className="text-slate-400">Not provided</span>}
                  {customer.email ? (
                    <VerifiedMark verified={customer.emailVerified} />
                  ) : null}
                </Detail>
                <Detail label="Registered on">{formatDateTime(customer.registeredAt)}</Detail>
                <Detail label="Last signed in">
                  {customer.hasSignedIn ? (
                    <>
                      {formatDateTime(customer.lastLoginAt)}
                      <span className="ml-1 text-xs text-slate-400">
                        ({formatRelative(customer.lastLoginAt)})
                      </span>
                    </>
                  ) : (
                    <span className="text-amber-700">Never</span>
                  )}
                </Detail>
                <Detail label="Total sign-ins">{formatNumber(customer.loginCount)}</Detail>
                <Detail label="Sign-in method">
                  {customer.hasPassword ? 'Password or one-time code' : 'One-time code only'}
                </Detail>
              </dl>
            </section>

            {/* --- Bookings ------------------------------------------------ */}
            <section>
              <h3 className="text-sm font-semibold text-navy">Bookings</h3>
              <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <MiniStat label="Total" value={formatNumber(customer.bookings.total)} />
                <MiniStat label="Completed" value={formatNumber(customer.bookings.completed)} />
                <MiniStat label="Cancelled" value={formatNumber(customer.bookings.cancelled)} />
                <MiniStat
                  label="Total spend"
                  value={formatMoney(customer.bookings.totalSpend)}
                  hint={
                    customer.bookings.outstanding
                      ? `${formatMoney(customer.bookings.outstanding)} unpaid`
                      : 'Completed trips only'
                  }
                />
              </div>

              {data.recentBookings.length ? (
                <ul className="mt-3 divide-y divide-slate-100 rounded-lg border border-slate-200">
                  {data.recentBookings.map((booking) => (
                    <li key={booking.id} className="flex flex-wrap items-center gap-3 px-3 py-2.5">
                      <Link
                        to={`/bookings/${booking.id}`}
                        className="font-medium text-brand-700 hover:underline"
                      >
                        {booking.bookingCode}
                      </Link>
                      <Badge tone={BOOKING_STATUS_TONE[booking.bookingStatus] || 'slate'}>
                        {booking.bookingStatus}
                      </Badge>
                      <span className="text-sm text-slate-500">
                        {formatMoney(booking.fare, booking.currencySymbol)}
                      </span>
                      <span className="ml-auto text-xs text-slate-400">
                        {formatRelative(booking.createdAt)}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-3 text-sm text-slate-500">
                  This customer has not booked anything yet.
                </p>
              )}
            </section>

            {/* --- Saved addresses ---------------------------------------- */}
            {customer.savedAddresses.length ? (
              <section>
                <h3 className="text-sm font-semibold text-navy">Saved addresses</h3>
                <ul className="mt-3 space-y-2">
                  {customer.savedAddresses.map((address) => (
                    <li key={address.id} className="rounded-lg bg-slate-50 px-3 py-2 text-sm">
                      <span className="font-medium text-slate-700">{address.label}</span>
                      <span className="ml-2 text-slate-600">{address.address}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            {/* --- Activity ------------------------------------------------ */}
            <section>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="text-sm font-semibold text-navy">Activity log</h3>
                <Link
                  to={`/activity?customerId=${customer.id}`}
                  className="text-xs font-semibold text-brand-700 hover:underline"
                >
                  See all {formatNumber(data.activity.total)} entries
                </Link>
              </div>

              {data.activity.byAction.length ? (
                <div className="mt-2 flex flex-wrap gap-2">
                  {data.activity.byAction.map((entry) => (
                    <Badge key={entry.action} tone={ACTIVITY_ACTION_TONE[entry.action] || 'slate'}>
                      {ACTIVITY_ACTION_LABELS[entry.action] || entry.action} ·{' '}
                      {formatNumber(entry.count)}
                    </Badge>
                  ))}
                </div>
              ) : null}

              {data.activity.items.length ? (
                <ul className="mt-3 max-h-64 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
                  {data.activity.items.map((entry) => (
                    <li key={entry.id} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
                      <span className="font-medium text-slate-700">
                        {ACTIVITY_ACTION_LABELS[entry.action] || entry.action}
                      </span>
                      <span className="text-xs text-slate-500">
                        {PLATFORM_LABELS[entry.platform] || entry.platform}
                        {entry.ip ? ` · ${entry.ip}` : ''}
                      </span>
                      <span className="ml-auto text-xs text-slate-400">
                        {formatDateTime(entry.createdAt)}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-3 text-sm text-slate-500">
                  Nothing has been recorded for this customer yet.
                </p>
              )}
            </section>
          </div>
        )}

        {customer ? (
          <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 p-5">
            <div className="min-w-0 flex-1">
              {confirmingBlock ? (
                <input
                  type="text"
                  value={blockReason}
                  onChange={(event) => setBlockReason(event.target.value)}
                  placeholder="Why is this account being blocked? (optional, recorded in the audit log)"
                  maxLength={300}
                  className="w-full rounded-xl border-0 px-3.5 py-2 text-sm text-slate-900 ring-1 ring-inset ring-brand-200 placeholder:text-slate-400 focus:ring-2 focus:ring-inset focus:ring-brand-500"
                />
              ) : (
                <p className="text-xs text-slate-500">
                  {isBlocked
                    ? 'A blocked customer is signed out of the app and cannot book.'
                    : 'Blocking signs this customer out of the app immediately.'}
                </p>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {confirmingBlock ? (
                <>
                  <Button
                    variant="danger"
                    loading={saving}
                    loadingLabel="Blocking"
                    onClick={() => changeStatus(CUSTOMER_STATUS.SUSPENDED)}
                  >
                    Confirm block
                  </Button>
                  <Button variant="ghost" onClick={() => setConfirmingBlock(false)}>
                    Cancel
                  </Button>
                </>
              ) : isBlocked ? (
                <Button
                  loading={saving}
                  loadingLabel="Unblocking"
                  onClick={() => changeStatus(CUSTOMER_STATUS.ACTIVE)}
                >
                  Unblock this customer
                </Button>
              ) : (
                <Button variant="secondary" onClick={() => setConfirmingBlock(true)}>
                  Block this customer
                </Button>
              )}
            </div>
          </footer>
        ) : null}
      </section>
    </div>
  );
}

function Detail({ label, children }) {
  return (
    <div>
      <dt className="text-xs font-medium uppercase tracking-wide text-slate-400">{label}</dt>
      <dd className="mt-0.5 text-slate-700">{children}</dd>
    </div>
  );
}

function MiniStat({ label, value, hint }) {
  return (
    <div className="rounded-xl bg-slate-50 px-3 py-2.5">
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <p className="mt-0.5 text-lg font-bold text-navy">{value}</p>
      {hint ? <p className="mt-0.5 text-xs text-slate-400">{hint}</p> : null}
    </div>
  );
}

/** Verification is only worth a word when it is missing - see CustomerListPage. */
function VerifiedMark({ verified }) {
  if (verified) return null;
  return <span className="ml-2 text-xs font-medium text-amber-700">not verified</span>;
}
