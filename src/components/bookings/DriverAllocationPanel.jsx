import { useCallback, useEffect, useMemo, useState } from 'react';
import { Card, CardHeader } from '../ui/Card';
import { Button } from '../ui/Button';
import { SelectField, TextField } from '../ui/Field';
import { Alert, Badge, ErrorState } from '../ui/Feedback';
import { SectionSpinner } from '../ui/Spinner';
import { api, toApiError, unwrap } from '../../lib/api';
import { formatDate, formatDateTime } from '../../lib/format';
import { DRIVER_ALLOCATION_STATUS, DRIVER_ALLOCATION_TONE } from '../../lib/bookingConstants';

/**
 * Allocating a driver to a booking.
 *
 * The roster comes from GET /admin/bookings/:id/drivers rather than from the
 * drivers list, because availability depends on *this booking's* dates and only
 * the server can answer that - it has to look at what else each driver is on.
 * Every active driver is listed either way, with a reason beside the ones that
 * cannot be chosen: an operator who cannot find a name assumes the record is
 * missing and goes looking for it, and "already on TX-000042" answers the
 * question the absence would have raised.
 *
 * The confirmation step is not ceremony. Allocating sends the customer a text
 * message with the driver's name and mobile number, which cannot be unsent, so
 * the operator is shown who they are about to send and to whom before it goes.
 */
export function DriverAllocationPanel({ booking, onChanged }) {
  const [state, setState] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [driverId, setDriverId] = useState('');
  const [note, setNote] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [releasing, setReleasing] = useState(false);
  const [releaseReason, setReleaseReason] = useState('');
  const [confirmRelease, setConfirmRelease] = useState(false);
  const [notice, setNotice] = useState(null);
  const [actionError, setActionError] = useState(null);

  const bookingId = booking.id;
  const isAllocated = booking.driverAllocationStatus === DRIVER_ALLOCATION_STATUS.ALLOCATED;
  const isTerminal = booking.isTerminal;

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await api.get(`/admin/bookings/${bookingId}/drivers`);
      setState(unwrap(response));
    } catch (caught) {
      setError(toApiError(caught));
    } finally {
      setLoading(false);
    }
  }, [bookingId]);

  useEffect(() => {
    // A finished booking cannot take a driver, so the roster is not fetched.
    if (isTerminal) {
      setLoading(false);
      return;
    }
    load();
  }, [load, isTerminal]);

  const drivers = state?.drivers || [];

  const selected = useMemo(
    () => drivers.find((driver) => driver.id === driverId) || null,
    [drivers, driverId]
  );

  async function handleAllocate() {
    if (!driverId) return;

    setSubmitting(true);
    setActionError(null);
    setNotice(null);

    try {
      const response = await api.post(`/admin/bookings/${bookingId}/driver`, {
        driverId,
        ...(note.trim() ? { note: note.trim() } : {}),
      });

      const body = unwrap(response);

      // The SMS outcome is reported rather than assumed. A failed text is not a
      // failed allocation - the driver is on the booking and the customer can
      // see them in the app - but the operator needs to know to ring them.
      const smsMessage = body?.sms?.sent
        ? `The customer was texted the driver details on ${body.sms.to}.`
        : `The SMS did not send${
            body?.sms?.error ? ` (${body.sms.error})` : ''
          }. Please call the customer with the driver details.`;
      const emailMessage = body?.driverEmail?.sent
        ? `Trip & directions email sent to driver (${body.driverEmail.to}).`
        : body?.driverEmail?.error
          ? `Driver email not sent (${body.driverEmail.error}).`
          : 'Driver email not sent.';

      setNotice(`${body.booking.driver?.name} allocated. ${smsMessage} ${emailMessage}`);

      setDriverId('');
      setNote('');
      setConfirming(false);
      onChanged?.(body.booking);
      await load();
    } catch (caught) {
      setActionError(toApiError(caught));
      setConfirming(false);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRelease() {
    setReleasing(true);
    setActionError(null);
    setNotice(null);

    try {
      const response = await api.delete(`/admin/bookings/${bookingId}/driver`, {
        data: releaseReason.trim() ? { reason: releaseReason.trim() } : {},
      });

      const body = unwrap(response);
      setNotice('The driver was removed. Allocate a replacement to text the customer again.');
      setReleaseReason('');
      setConfirmRelease(false);
      onChanged?.(body.booking);
      await load();
    } catch (caught) {
      setActionError(toApiError(caught));
      setConfirmRelease(false);
    } finally {
      setReleasing(false);
    }
  }

  return (
    <Card>
      <CardHeader
        title="Driver allocation"
        description="The customer sees this status in their app, and is texted the driver's name and mobile number when you allocate one."
        action={
          <Badge tone={DRIVER_ALLOCATION_TONE[booking.driverAllocationStatus] || 'slate'}>
            {booking.driverAllocationStatus || 'Not Allocated'}
          </Badge>
        }
      />

      {notice ? (
        <Alert tone="success" className="mt-4" onDismiss={() => setNotice(null)}>
          {notice}
        </Alert>
      ) : null}

      {actionError ? (
        <Alert tone="error" className="mt-4" onDismiss={() => setActionError(null)}>
          {actionError.message}
        </Alert>
      ) : null}

      {/* --- The driver who is on it, if any ---------------------------- */}
      {isAllocated && booking.driver ? (
        <div className="mt-5 rounded-lg bg-green-50 p-4 ring-1 ring-inset ring-green-200">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="font-semibold text-slate-900">{booking.driver.name}</p>
              <p className="text-sm text-slate-700">{booking.driver.phone}</p>
              <dl className="mt-2 space-y-0.5 text-xs text-slate-600">
                {booking.driver.driverCode ? (
                  <div>
                    <dt className="inline font-medium">Driver ID: </dt>
                    <dd className="inline">{booking.driver.driverCode}</dd>
                  </div>
                ) : null}
                {booking.driver.vehicleNumber ? (
                  <div>
                    <dt className="inline font-medium">Vehicle: </dt>
                    <dd className="inline">{booking.driver.vehicleNumber}</dd>
                  </div>
                ) : null}
                <div>
                  <dt className="inline font-medium">Allocated: </dt>
                  <dd className="inline">{formatDateTime(booking.driver.assignedAt)}</dd>
                </div>
                {booking.driver.allocatedBy ? (
                  <div>
                    <dt className="inline font-medium">By: </dt>
                    <dd className="inline">{booking.driver.allocatedBy}</dd>
                  </div>
                ) : null}
                <div>
                  <dt className="inline font-medium">Customer SMS: </dt>
                  <dd className="inline">
                    {booking.driver.smsSentAt
                      ? `sent ${formatDateTime(booking.driver.smsSentAt)} to ${
                          booking.driver.smsTo || 'their number'
                        }`
                      : booking.driver.smsError || 'not sent'}
                  </dd>
                </div>
                <div>
                  <dt className="inline font-medium">Driver Email: </dt>
                  <dd className="inline">
                    {booking.driver.emailSentAt
                      ? `sent ${formatDateTime(booking.driver.emailSentAt)} to ${
                          booking.driver.emailTo || 'their email'
                        }`
                      : booking.driver.emailError || 'not sent'}
                  </dd>
                </div>
              </dl>
            </div>

            {!isTerminal ? (
              <div className="shrink-0">
                {confirmRelease ? (
                  <div className="w-64 space-y-2">
                    <TextField
                      label="Why are they coming off?"
                      placeholder="Optional - goes in the booking history"
                      value={releaseReason}
                      onChange={(event) => setReleaseReason(event.target.value)}
                    />
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        variant="danger"
                        loading={releasing}
                        loadingLabel="Removing"
                        onClick={handleRelease}
                      >
                        Remove driver
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setConfirmRelease(false)}
                        disabled={releasing}
                      >
                        Keep
                      </Button>
                    </div>
                  </div>
                ) : (
                  <Button size="sm" variant="secondary" onClick={() => setConfirmRelease(true)}>
                    Change driver
                  </Button>
                )}
              </div>
            ) : null}
          </div>
        </div>
      ) : (
        <Alert tone={isTerminal ? 'info' : 'warning'} className="mt-5">
          {isTerminal
            ? `This booking is ${booking.bookingStatus}, so no driver can be allocated to it.`
            : 'No driver is on this booking yet. The customer can see that in their app and is waiting on it.'}
        </Alert>
      )}

      {/* --- Choosing somebody ----------------------------------------- */}
      {!isTerminal ? (
        <div className="mt-5 border-t border-slate-100 pt-5">
          {loading ? (
            <SectionSpinner label="Loading the roster" />
          ) : error ? (
            <ErrorState message={error.message} onRetry={load} />
          ) : drivers.length === 0 ? (
            <Alert tone="warning">
              There are no active drivers on the roster. Add one in Driver Collection first.
            </Alert>
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <SelectField
                  label={isAllocated ? 'Allocate a different driver' : 'Allocate a driver'}
                  hint={
                    state?.hire
                      ? `Free for ${formatDate(state.hire.startAt)} - ${formatDate(
                          state.hire.endAt
                        )}: ${state.availableCount} of ${drivers.length}`
                      : undefined
                  }
                  value={driverId}
                  onChange={(event) => {
                    setDriverId(event.target.value);
                    setConfirming(false);
                  }}
                >
                  <option value="">Choose a driver</option>
                  {drivers.map((driver) => (
                    <option
                      key={driver.id}
                      value={driver.id}
                      // Unavailable drivers are listed but not selectable, so
                      // the reason beside their name is readable without the
                      // operator wondering where they went.
                      disabled={!driver.isAvailable || driver.isAllocatedToThisBooking}
                    >
                      {driver.fullName} ({driver.driverId})
                      {driver.isAllocatedToThisBooking
                        ? ' - already on this booking'
                        : driver.unavailableReasons.length
                          ? ` - ${driver.unavailableReasons.join(', ')}`
                          : ''}
                    </option>
                  ))}
                </SelectField>

                <TextField
                  label="Note (optional)"
                  placeholder="Goes in the booking history"
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                />
              </div>

              {selected ? (
                <div className="mt-4 rounded-lg bg-slate-50 p-4 text-sm ring-1 ring-inset ring-slate-200">
                  <p className="font-semibold text-slate-900">
                    {selected.fullName}{' '}
                    <span className="font-normal text-slate-500">({selected.driverId})</span>
                  </p>
                  <p className="text-slate-700">{selected.phone}</p>
                  <p className="mt-1 text-xs text-slate-500">
                    Licence {selected.licenceNumber}
                    {selected.licenceExpiryDate
                      ? `, expires ${formatDate(selected.licenceExpiryDate)}`
                      : ''}
                    {selected.assignedVehicle?.registrationNumber
                      ? ` - usually drives ${selected.assignedVehicle.registrationNumber}`
                      : ''}
                  </p>

                  {confirming ? (
                    <div className="mt-4 rounded-lg bg-amber-50 p-3 ring-1 ring-inset ring-amber-200">
                      <p className="text-sm text-amber-900">
                        This texts <span className="font-semibold">{selected.fullName}</span>
                        {"'"}s name and number{' '}
                        <span className="font-semibold">{selected.phone}</span> to{' '}
                        <span className="font-semibold">
                          {booking.customer?.phone || 'the customer'}
                        </span>
                        . A text cannot be unsent.
                      </p>
                      <div className="mt-3 flex gap-2">
                        <Button
                          size="sm"
                          loading={submitting}
                          loadingLabel="Allocating"
                          onClick={handleAllocate}
                        >
                          Allocate and text the customer
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setConfirming(false)}
                          disabled={submitting}
                        >
                          Cancel
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-3">
                      <Button size="sm" onClick={() => setConfirming(true)}>
                        {isAllocated ? 'Replace driver' : 'Allocate driver'}
                      </Button>
                    </div>
                  )}
                </div>
              ) : null}
            </>
          )}
        </div>
      ) : null}
    </Card>
  );
}
