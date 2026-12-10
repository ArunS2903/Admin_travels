import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Card, CardHeader, PageHeader } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { SelectField } from '../../components/ui/Field';
import { Alert, Badge, ErrorState } from '../../components/ui/Feedback';
import { FullPageSpinner } from '../../components/ui/Spinner';
import { DriverAllocationPanel } from '../../components/bookings/DriverAllocationPanel';
import { api, resolveMediaUrl, toApiError, unwrap } from '../../lib/api';
import { formatDate, formatDateTime, formatMoney } from '../../lib/format';
import { BOOKING_STATUS_TONE, PAYMENT_STATUS_TONE } from '../../lib/bookingConstants';

/**
 * One booking, and the two things an operator does to it: move its status, and
 * put a driver on it.
 *
 * The status menu offers only `allowedTransitions` as the server reported them,
 * rather than every status with the invalid ones refused on submit. The same
 * transition map lives in backend/src/constants/domain.js and is served from
 * the detail response precisely so the panel does not need its own copy to
 * drift out of step.
 *
 * Driver allocation is deliberately *not* part of the status menu. Moving a
 * booking to "Driver Assigned" without naming a driver would leave the customer
 * app saying a driver is on the way with nobody to show them, so the server
 * only writes that status as a consequence of an allocation - see
 * backend/src/services/driverAllocation.service.js.
 */
export function BookingDetailPage() {
  const { bookingId } = useParams();

  const [booking, setBooking] = useState(null);
  const [vehicle, setVehicle] = useState(null);
  const [allowedTransitions, setAllowedTransitions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [actionError, setActionError] = useState(null);
  const [nextStatus, setNextStatus] = useState('');
  const [movingStatus, setMovingStatus] = useState(false);
  const [updatingPayment, setUpdatingPayment] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await api.get(`/admin/bookings/${bookingId}`);
      const body = unwrap(response);
      setBooking(body.booking);
      setVehicle(body.vehicle);
      setAllowedTransitions(body.allowedTransitions || []);
    } catch (caught) {
      setError(toApiError(caught));
    } finally {
      setLoading(false);
    }
  }, [bookingId]);

  useEffect(() => {
    load();
  }, [load]);

  /// Applied after an allocation so the page reflects the change without a
  /// second round trip, while `load` still runs for the rest of the response.
  function applyUpdated(updated) {
    setBooking(updated);
  }

  async function handleStatusMove(targetStatus, note) {
    if (!targetStatus) return;

    setMovingStatus(true);
    setActionError(null);
    setNotice(null);

    try {
      const response = await api.patch(`/admin/bookings/${bookingId}/status`, {
        status: targetStatus,
        ...(note ? { note } : {}),
      });
      const body = unwrap(response);
      setBooking(body.booking);
      setAllowedTransitions(body.allowedTransitions || []);
      setNextStatus('');
      setNotice(
        body.booking.customer?.phone
          ? `Booking is now ${body.booking.bookingStatus}. The customer has been texted.`
          : `Booking is now ${body.booking.bookingStatus}.`
      );
    } catch (caught) {
      setActionError(toApiError(caught));
    } finally {
      setMovingStatus(false);
    }
  }

  async function handleStatusChange() {
    await handleStatusMove(nextStatus);
  }

  async function handlePaymentStatus(targetStatus) {
    setUpdatingPayment(true);
    setActionError(null);
    setNotice(null);

    try {
      const response = await api.patch(`/admin/bookings/${bookingId}/payment-status`, {
        status: targetStatus,
      });
      const body = unwrap(response);
      setBooking(body.booking);
      setNotice(`Payment status updated to ${body.booking.paymentStatus}.`);
    } catch (caught) {
      setActionError(toApiError(caught));
    } finally {
      setUpdatingPayment(false);
    }
  }

  if (loading && !booking) return <FullPageSpinner label="Loading booking" />;

  if (error && !booking) {
    return (
      <Card>
        <ErrorState title="Could not load this booking" message={error.message} onRetry={load} />
      </Card>
    );
  }

  const symbol = booking.hire?.currencySymbol || booking.fareBreakdown?.currencySymbol || '₹';
  // Resolved against the API origin: the backend serves these as paths, and
  // this panel is on its own origin.
  const photos = (
    booking.vehicle?.imageUrls?.length
      ? booking.vehicle.imageUrls
      : booking.vehicle?.imageUrl
        ? [booking.vehicle.imageUrl]
        : []
  )
    .map(resolveMediaUrl)
    .filter(Boolean);

  return (
    <>
      <PageHeader
        title={booking.bookingCode}
        description={`${booking.customer?.name || 'Customer'} - ${
          booking.vehicle?.name || booking.vehicleType?.name || 'vehicle'
        }`}
        action={
          <div className="flex gap-2">
            <Button variant="secondary" onClick={load} loading={loading} loadingLabel="Refreshing">
              Refresh
            </Button>
            <Link
              to="/bookings"
              className="inline-flex items-center rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-navy ring-1 ring-inset ring-brand-200 transition hover:bg-brand-50"
            >
              All bookings
            </Link>
          </div>
        }
      />

      {notice ? (
        <Alert tone="success" className="mb-5" onDismiss={() => setNotice(null)}>
          {notice}
        </Alert>
      ) : null}

      {actionError ? (
        <Alert tone="error" className="mb-5" onDismiss={() => setActionError(null)}>
          {actionError.message}
        </Alert>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          {/* --- Driver allocation: the reason this page exists -------- */}
          <DriverAllocationPanel booking={booking} onChanged={applyUpdated} />

          {/* --- The booking itself ----------------------------------- */}
          <Card>
            <CardHeader
              title="Booking"
              action={
                <div className="flex flex-wrap gap-2">
                  <Badge tone={BOOKING_STATUS_TONE[booking.bookingStatus] || 'slate'}>
                    {booking.bookingStatus}
                  </Badge>
                  <Badge tone={PAYMENT_STATUS_TONE[booking.paymentStatus] || 'slate'}>
                    {booking.paymentStatus}
                  </Badge>
                </div>
              }
            />

            <dl className="mt-5 grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
              <Row label="Booking ID" value={booking.bookingCode} />
              <Row label="Booked on" value={formatDateTime(booking.createdAt)} />
              {booking.source === 'call_order' ? (
                <Row label="Source" value="Call Order Booking" />
              ) : null}
              {booking.pickupTime ? (
                <Row label="Pickup time" value={booking.pickupTime} />
              ) : null}

              {booking.hire ? (
                <>
                  <Row label="Booking date" value={formatDate(booking.hire.startAt)} />
                  <Row label="Return date" value={formatDate(booking.hire.endAt)} />
                  <Row
                    label="Duration"
                    value={booking.hire.days === 1 ? '1 day' : `${booking.hire.days} days`}
                  />
                  <Row
                    label="Daily rate"
                    value={formatMoney(booking.hire.dailyRate, symbol)}
                  />
                  <Row
                    label="Hire charge"
                    value={formatMoney(booking.hire.hireCharge, symbol)}
                  />
                  <Row
                    label="Security deposit"
                    value={
                      booking.hire.securityDeposit
                        ? `${formatMoney(booking.hire.securityDeposit, symbol)} (refundable)`
                        : 'None'
                    }
                  />
                  <Row
                    label="Amount due"
                    value={formatMoney(booking.hire.amountDue, symbol)}
                    strong
                  />
                </>
              ) : (
                <Row
                  label="Amount"
                  value={formatMoney(booking.displayFare, symbol)}
                  strong
                />
              )}

              <Row label="Payment method" value={booking.paymentMethod} />
              <Row label="Pickup" value={booking.pickup?.address} wide />
              <Row label="Drop" value={booking.destination?.address} wide />
              {booking.specialInstructions ? (
                <Row label="Customer note" value={booking.specialInstructions} wide />
              ) : null}
            </dl>
          </Card>

          {/* --- The vehicle, with the photographs the customer saw ---- */}
          {booking.vehicle ? (
            <Card>
              <CardHeader
                title="Vehicle"
                description="As it was when the customer booked it. The live record may have changed since."
                action={
                  booking.vehicleId ? (
                    <Link
                      to={`/vehicles/${booking.vehicleId}`}
                      className="text-sm font-semibold text-brand-700 hover:underline"
                    >
                      Open vehicle
                    </Link>
                  ) : null
                }
              />

              {photos.length ? (
                <div className="mt-4 flex gap-3 overflow-x-auto pb-1">
                  {photos.map((url) => (
                    <a
                      key={url}
                      href={url}
                      target="_blank"
                      rel="noreferrer"
                      className="shrink-0"
                    >
                      <img
                        src={url}
                        alt={booking.vehicle.name || 'Vehicle photo'}
                        className="h-28 w-44 rounded-lg object-cover ring-1 ring-slate-200"
                        loading="lazy"
                      />
                    </a>
                  ))}
                </div>
              ) : (
                <p className="mt-4 text-sm text-slate-500">
                  No photographs were on this vehicle when it was booked.
                </p>
              )}

              <dl className="mt-5 grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
                <Row label="Name" value={booking.vehicle.name} />
                <Row label="Registration" value={booking.vehicle.registrationNumber} />
                <Row
                  label="Make and model"
                  value={[booking.vehicle.brand, booking.vehicle.model, booking.vehicle.year]
                    .filter(Boolean)
                    .join(' ')}
                />
                <Row label="Seats" value={booking.vehicle.seatingCapacity} />
                <Row label="Fuel" value={booking.vehicle.fuelType} />
                <Row label="Transmission" value={booking.vehicle.transmission} />
                {vehicle ? (
                  <Row label="Now" value={`${vehicle.availabilityStatus} in the fleet`} />
                ) : null}
              </dl>
            </Card>
          ) : null}

          {/* --- History ---------------------------------------------- */}
          <Card>
            <CardHeader title="History" description="Every status change, and who made it." />
            <ol className="mt-5 space-y-3 text-sm">
              {(booking.statusHistory || []).map((event, index) => (
                <li key={`${event.status}-${event.at}-${index}`} className="flex gap-3">
                  <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-brand-500" />
                  <div className="min-w-0">
                    <p className="font-medium text-slate-800">
                      {event.status}
                      <span className="ml-2 text-xs font-normal text-slate-500">
                        {formatDateTime(event.at)}
                      </span>
                    </p>
                    {event.note ? <p className="text-slate-600">{event.note}</p> : null}
                    <p className="text-xs text-slate-400">by {event.byRole || 'system'}</p>
                  </div>
                </li>
              ))}
            </ol>
          </Card>
        </div>

        {/* --- Side column -------------------------------------------- */}
        <div className="space-y-5">
          <Card>
            <CardHeader title="Customer" />
            <dl className="mt-4 space-y-3 text-sm">
              <Row label="Name" value={booking.customer?.name} wide />
              <Row label="Mobile" value={booking.customer?.phone} wide />
              <Row label="Email" value={booking.customer?.email || 'Not added'} wide />
            </dl>
            <p className="mt-4 text-xs text-slate-500">
              Driver details are texted to this mobile number when you allocate a driver.
            </p>
          </Card>

          {booking.bookingStatus === 'Pending' ? (
            <Card>
              <CardHeader
                title="Booking Approval"
                description="Review this pending booking and choose whether to confirm or reject it."
              />
              <div className="mt-4 flex gap-3">
                <Button
                  className="flex-1"
                  loading={movingStatus}
                  loadingLabel="Confirming"
                  onClick={() => handleStatusMove('Confirmed', 'Approved by admin.')}
                >
                  Confirm
                </Button>
                <Button
                  variant="danger"
                  className="flex-1"
                  loading={movingStatus}
                  loadingLabel="Rejecting"
                  onClick={() => handleStatusMove('Cancelled', 'Rejected by admin.')}
                >
                  Reject
                </Button>
              </div>
            </Card>
          ) : null}

          <Card>
            <CardHeader
              title="Move the status"
              description="Only the necessary status options are shown. Driver assignment is managed above."
            />

            {allowedTransitions.length === 0 ? (
              <Alert tone="info" className="mt-4">
                This booking is {booking.bookingStatus} and cannot change status.
              </Alert>
            ) : (
              <div className="mt-4 space-y-3">
                <SelectField
                  label="New status"
                  value={nextStatus}
                  onChange={(event) => setNextStatus(event.target.value)}
                >
                  <option value="">Choose a status</option>
                  {allowedTransitions
                    .filter((status) => status !== 'Driver Assigned')
                    .map((status) => (
                      <option key={status} value={status}>
                        {status === 'Cancelled' && booking.bookingStatus === 'Pending'
                          ? 'Reject (Cancelled)'
                          : status}
                      </option>
                    ))}
                </SelectField>

                <Button
                  fullWidth
                  disabled={!nextStatus}
                  loading={movingStatus}
                  loadingLabel="Updating"
                  onClick={handleStatusChange}
                >
                  Update status
                </Button>

                <p className="text-xs text-slate-500">
                  {booking.customer?.phone
                    ? `An SMS describing the new status is sent to ${booking.customer?.phone}, and the customer sees it in the app.`
                    : 'This customer has no mobile number on file, so no SMS is sent. They still see the change in the app.'}
                </p>
              </div>
            )}
          </Card>

          <Card>
            <CardHeader
              title="Payment"
              action={
                <Badge tone={PAYMENT_STATUS_TONE[booking.paymentStatus] || 'slate'}>
                  {booking.paymentStatus}
                </Badge>
              }
            />
            <dl className="mt-4 space-y-3 text-sm">
              <Row label="Status" value={booking.payment?.status || booking.paymentStatus} wide />
              <Row
                label="Amount"
                value={formatMoney(booking.payment?.amount ?? booking.displayFare, symbol)}
                wide
              />
              <Row label="Method" value={booking.payment?.method || booking.paymentMethod} wide />
              {booking.payment?.transactionId ? (
                <Row label="Reference" value={booking.payment.transactionId} wide />
              ) : null}
              {booking.payment?.verifiedAt ? (
                <Row
                  label="Confirmed"
                  value={`${formatDateTime(booking.payment.verifiedAt)}${
                    booking.payment.verifiedByName ? ` by ${booking.payment.verifiedByName}` : ''
                  }`}
                  wide
                />
              ) : null}
            </dl>

            <div className="mt-4 border-t border-slate-100 pt-4">
              {booking.paymentStatus === 'Paid' ? (
                <Alert tone="success">
                  Payment is marked Paid and cannot be changed back to Unpaid.
                </Alert>
              ) : (
                <div className="space-y-2">
                  <Button
                    fullWidth
                    loading={updatingPayment}
                    loadingLabel="Updating"
                    onClick={() => handlePaymentStatus('Paid')}
                  >
                    Mark as Paid
                  </Button>
                  {booking.paymentStatus !== 'Unpaid' ? (
                    <Button
                      fullWidth
                      variant="secondary"
                      loading={updatingPayment}
                      loadingLabel="Updating"
                      onClick={() => handlePaymentStatus('Unpaid')}
                    >
                      Mark as Unpaid
                    </Button>
                  ) : null}
                </div>
              )}
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}

function Row({ label, value, wide = false, strong = false }) {
  return (
    <div className={wide ? 'sm:col-span-2' : undefined}>
      <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</dt>
      <dd
        className={`mt-0.5 break-words ${
          strong ? 'font-semibold text-slate-900' : 'text-slate-800'
        }`}
      >
        {value === null || value === undefined || value === '' ? '--' : value}
      </dd>
    </div>
  );
}
