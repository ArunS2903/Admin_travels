import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Card, CardHeader, PageHeader, StatTile } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { SelectField, TextField } from '../../components/ui/Field';
import { Alert, Badge, EmptyState, ErrorState } from '../../components/ui/Feedback';
import { Pagination } from '../../components/ui/Pagination';
import { SectionSpinner } from '../../components/ui/Spinner';
import { api, toApiError, unwrap } from '../../lib/api';
import { formatDate, formatDateTime, formatMoney, formatNumber, formatRelative } from '../../lib/format';
import { BOOKING_STATUS_TONE, PAYMENT_STATUS_TONE } from '../../lib/bookingConstants';

function todayYmd() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatTime12h(hhmm) {
  if (!hhmm || typeof hhmm !== 'string') return '--';
  const match = hhmm.match(/^(\d{2}):(\d{2})$/);
  if (!match) return hhmm;
  const h24 = Number(match[1]);
  const mins = match[2];
  const suffix = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 || 12;
  return `${h12}:${mins} ${suffix}`;
}

const INITIAL_FORM = () => ({
  customerName: '',
  customerPhone: '',
  fromDate: todayYmd(),
  returnDate: todayYmd(),
  pickupTime: '09:00',
  destinationAddress: '',
  pickupAddress: '',
  vehicleId: '',
  estimatedFare: '',
  paymentMethod: 'Cash',
  bookingStatus: 'Confirmed',
  specialInstructions: '',
});

/**
 * Call Order Booking workspace:
 *   1. Create bookings from phone calls with automatic customer identification.
 *   2. View repeat booking counts, previous destinations, pickup dates/times,
 *      and complete booking history for any customer.
 *   3. Create repeat bookings under an existing customer profile without
 *      creating duplicate customer accounts.
 */
export function CallOrderBookingPage() {
  const [form, setForm] = useState(INITIAL_FORM);
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [submitNotice, setSubmitNotice] = useState(null);
  const [submitError, setSubmitError] = useState(null);
  const [showOptional, setShowOptional] = useState(false);

  // Live customer identification (via phone typing or search selection)
  const [identified, setIdentified] = useState(null);
  const [identifying, setIdentifying] = useState(false);
  const [selectedCustomerId, setSelectedCustomerId] = useState(null);

  // Quick customer search dropdown (search by name or phone)
  const [customerSearchQuery, setCustomerSearchQuery] = useState('');
  const [customerSearchResults, setCustomerSearchResults] = useState([]);
  const [searchingCustomers, setSearchingCustomers] = useState(false);

  // Active vehicles for optional vehicle selection
  const [vehicles, setVehicles] = useState([]);

  // Bottom tabs: Call Order Bookings vs Customer Profiles & History
  const [activeTab, setActiveTab] = useState('bookings');

  // Call order bookings table
  const [bookingsData, setBookingsData] = useState(null);
  const [bookingsLoading, setBookingsLoading] = useState(true);
  const [bookingsError, setBookingsError] = useState(null);
  const [bookingsPage, setBookingsPage] = useState(1);
  const [bookingsSearch, setBookingsSearch] = useState('');
  const [bookingsDebouncedSearch, setBookingsDebouncedSearch] = useState('');

  // Customers directory with booking counts
  const [customersData, setCustomersData] = useState(null);
  const [customersLoading, setCustomersLoading] = useState(false);
  const [customersError, setCustomersError] = useState(null);
  const [customersPage, setCustomersPage] = useState(1);
  const [customersSearch, setCustomersSearch] = useState('');
  const [customersDebouncedSearch, setCustomersDebouncedSearch] = useState('');
  const [onlyRepeat, setOnlyRepeat] = useState(false);

  // History modal for inspecting any customer's complete booking history
  const [historyModal, setHistoryModal] = useState({
    open: false,
    loading: false,
    error: null,
    data: null,
  });

  // Load vehicles for optional assignment
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await api.get('/admin/vehicles?limit=100&isActive=true');
        const body = unwrap(res);
        if (!cancelled) setVehicles(body.items || []);
      } catch {
        // Vehicle selection is optional.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Debounce table search
  useEffect(() => {
    const t = setTimeout(() => {
      setBookingsPage(1);
      setBookingsDebouncedSearch(bookingsSearch);
    }, 300);
    return () => clearTimeout(t);
  }, [bookingsSearch]);

  useEffect(() => {
    const t = setTimeout(() => {
      setCustomersPage(1);
      setCustomersDebouncedSearch(customersSearch);
    }, 300);
    return () => clearTimeout(t);
  }, [customersSearch]);

  const loadCallBookings = useCallback(async () => {
    setBookingsLoading(true);
    setBookingsError(null);
    try {
      const qs = new URLSearchParams({
        page: String(bookingsPage),
        limit: '15',
      });
      if (bookingsDebouncedSearch.trim()) qs.set('search', bookingsDebouncedSearch.trim());
      const res = await api.get(`/admin/call-bookings?${qs.toString()}`);
      setBookingsData(unwrap(res));
    } catch (caught) {
      setBookingsError(toApiError(caught));
    } finally {
      setBookingsLoading(false);
    }
  }, [bookingsPage, bookingsDebouncedSearch]);

  const loadCustomersDirectory = useCallback(async () => {
    setCustomersLoading(true);
    setCustomersError(null);
    try {
      const qs = new URLSearchParams({
        page: String(customersPage),
        limit: '15',
        onlyRepeat: String(onlyRepeat),
      });
      if (customersDebouncedSearch.trim()) qs.set('search', customersDebouncedSearch.trim());
      const res = await api.get(`/admin/call-bookings/customers?${qs.toString()}`);
      setCustomersData(unwrap(res));
    } catch (caught) {
      setCustomersError(toApiError(caught));
    } finally {
      setCustomersLoading(false);
    }
  }, [customersPage, customersDebouncedSearch, onlyRepeat]);

  useEffect(() => {
    loadCallBookings();
  }, [loadCallBookings]);

  useEffect(() => {
    if (activeTab === 'customers') {
      loadCustomersDirectory();
    }
  }, [activeTab, loadCustomersDirectory]);

  // Automatic identification by contact number as the operator types
  useEffect(() => {
    const raw = form.customerPhone.trim();
    const digits = raw.replace(/\D/g, '');
    if (digits.length < 10) {
      setIdentified(null);
      if (!selectedCustomerId) return undefined;
      return undefined;
    }

    let cancelled = false;
    setIdentifying(true);
    const timer = setTimeout(async () => {
      try {
        const res = await api.get(
          `/admin/call-bookings/customers/identify?phone=${encodeURIComponent(raw)}`
        );
        const body = unwrap(res);
        if (cancelled) return;
        if (body.found && body.customer) {
          setIdentified(body);
          setSelectedCustomerId(body.customer.id);
          // Auto-fill Customer Name if blank so operator saves typing
          setForm((prev) =>
            prev.customerName.trim()
              ? prev
              : { ...prev, customerName: body.customer.fullName || '' }
          );
        } else {
          setIdentified(body);
          setSelectedCustomerId(null);
        }
      } catch {
        if (!cancelled) setIdentified(null);
      } finally {
        if (!cancelled) setIdentifying(false);
      }
    }, 320);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [form.customerPhone, selectedCustomerId]);

  // Quick customer search by name or phone
  useEffect(() => {
    const q = customerSearchQuery.trim();
    if (q.length < 2) {
      setCustomerSearchResults([]);
      return undefined;
    }

    let cancelled = false;
    setSearchingCustomers(true);
    const timer = setTimeout(async () => {
      try {
        const res = await api.get(
          `/admin/call-bookings/customers/search?q=${encodeURIComponent(q)}&limit=8`
        );
        const body = unwrap(res);
        if (!cancelled) setCustomerSearchResults(body.items || []);
      } catch {
        if (!cancelled) setCustomerSearchResults([]);
      } finally {
        if (!cancelled) setSearchingCustomers(false);
      }
    }, 250);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [customerSearchQuery]);

  async function selectExistingCustomer(customerId) {
    setIdentifying(true);
    setCustomerSearchQuery('');
    setCustomerSearchResults([]);
    try {
      const res = await api.get(`/admin/call-bookings/customers/${customerId}/history`);
      const body = unwrap(res);
      setIdentified({ found: true, ...body });
      setSelectedCustomerId(body.customer.id);
      setForm((prev) => ({
        ...prev,
        customerName: body.customer.fullName || prev.customerName,
        customerPhone: body.customer.phone || prev.customerPhone,
      }));
      setFieldErrors((prev) => ({ ...prev, customerName: undefined, customerPhone: undefined }));
    } catch (caught) {
      setSubmitError(toApiError(caught));
    } finally {
      setIdentifying(false);
    }
  }

  async function openHistoryModal(customerId) {
    setHistoryModal({ open: true, loading: true, error: null, data: null });
    try {
      const res = await api.get(`/admin/call-bookings/customers/${customerId}/history`);
      setHistoryModal({ open: true, loading: false, error: null, data: unwrap(res) });
    } catch (caught) {
      setHistoryModal({ open: true, loading: false, error: toApiError(caught), data: null });
    }
  }

  function updateField(name, value) {
    setForm((prev) => {
      const next = { ...prev, [name]: value };
      if (name === 'fromDate' && next.returnDate && next.returnDate < value) {
        next.returnDate = value;
      }
      return next;
    });
    setFieldErrors((prev) => ({ ...prev, [name]: undefined }));
  }

  function validateForm() {
    const errs = {};
    if (!form.customerName.trim() || form.customerName.trim().length < 2) {
      errs.customerName = 'Enter the customer name (at least 2 characters).';
    }
    if (!form.customerPhone.trim() || form.customerPhone.replace(/\D/g, '').length < 7) {
      errs.customerPhone = 'Enter a valid customer contact number.';
    }
    if (!form.fromDate) errs.fromDate = 'Select a From date.';
    if (!form.returnDate) errs.returnDate = 'Select a Return date.';
    else if (form.fromDate && form.returnDate < form.fromDate) {
      errs.returnDate = 'Return date must be on or after the From date.';
    }
    if (!form.pickupTime) errs.pickupTime = 'Enter a pickup time.';
    if (!form.destinationAddress.trim() || form.destinationAddress.trim().length < 2) {
      errs.destinationAddress = 'Enter the destination or travel location.';
    }
    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setSubmitNotice(null);
    setSubmitError(null);
    if (!validateForm()) return;

    setSubmitting(true);
    try {
      const payload = {
        ...(selectedCustomerId ? { customerId: selectedCustomerId } : {}),
        customerName: form.customerName.trim(),
        customerPhone: form.customerPhone.trim(),
        fromDate: form.fromDate,
        returnDate: form.returnDate,
        pickupTime: form.pickupTime,
        destinationAddress: form.destinationAddress.trim(),
        ...(form.pickupAddress.trim() ? { pickupAddress: form.pickupAddress.trim() } : {}),
        ...(form.vehicleId ? { vehicleId: form.vehicleId } : {}),
        ...(form.estimatedFare !== '' ? { estimatedFare: Number(form.estimatedFare) } : {}),
        paymentMethod: form.paymentMethod,
        bookingStatus: form.bookingStatus,
        ...(form.specialInstructions.trim()
          ? { specialInstructions: form.specialInstructions.trim() }
          : {}),
      };

      const res = await api.post('/admin/call-bookings', payload);
      const body = unwrap(res);

      setSubmitNotice({
        bookingCode: body.booking.bookingCode,
        bookingId: body.booking.id,
        isRepeatCustomer: body.isRepeatCustomer,
        totalCustomerBookings: body.totalCustomerBookings,
        customerName: body.customer.fullName,
      });

      // Refresh identified customer's history immediately so the operator sees
      // the new ride added to their profile.
      if (body.customer?.id) {
        const histRes = await api.get(`/admin/call-bookings/customers/${body.customer.id}/history`);
        const histBody = unwrap(histRes);
        setIdentified({ found: true, ...histBody });
        setSelectedCustomerId(body.customer.id);
      }

      // Reset trip fields while keeping customer context clear or ready for next call
      setForm((prev) => ({
        ...INITIAL_FORM(),
        customerName: prev.customerName,
        customerPhone: prev.customerPhone,
      }));

      await loadCallBookings();
      if (activeTab === 'customers') {
        await loadCustomersDirectory();
      }
    } catch (caught) {
      const apiErr = toApiError(caught);
      setSubmitError(apiErr);
      if (apiErr.field) {
        setFieldErrors((prev) => ({ ...prev, [apiErr.field]: apiErr.message }));
      }
    } finally {
      setSubmitting(false);
    }
  }

  function handleClearCustomer() {
    setSelectedCustomerId(null);
    setIdentified(null);
    setForm(INITIAL_FORM());
    setFieldErrors({});
    setSubmitNotice(null);
    setSubmitError(null);
  }

  const bookingItems = bookingsData?.items || [];
  const customerItems = customersData?.items || [];

  const matchedCustomer = identified?.found ? identified.customer : null;
  const matchedStats = identified?.found ? identified.stats : null;
  const matchedHistory = identified?.found ? identified.bookings || [] : [];

  const repeatCountInPage = useMemo(
    () => bookingItems.filter((b) => (b.customerBookingCount || 1) > 1).length,
    [bookingItems]
  );

  return (
    <>
      <PageHeader
        title="Call Order Booking"
        description="Create bookings received over the phone. Existing customers are automatically identified by contact number so repeat trips stay linked to one customer profile."
        action={
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={loadCallBookings} loading={bookingsLoading}>
              Refresh
            </Button>
            <Link
              to="/bookings"
              className="inline-flex items-center rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-navy ring-1 ring-inset ring-brand-200 transition hover:bg-brand-50"
            >
              All Bookings
            </Link>
          </div>
        }
      />

      {submitNotice ? (
        <Alert
          tone="success"
          className="mb-5"
          title={`Booking ${submitNotice.bookingCode} saved`}
          onDismiss={() => setSubmitNotice(null)}
        >
          <p>
            {submitNotice.isRepeatCustomer
              ? `Saved under existing customer profile (${submitNotice.customerName}) — now ${submitNotice.totalCustomerBookings} total bookings without creating a duplicate account.`
              : `Created new customer profile for ${submitNotice.customerName} and saved booking ${submitNotice.bookingCode}.`}
          </p>
          <div className="mt-2 flex flex-wrap gap-3">
            <Link
              to={`/bookings/${submitNotice.bookingId}`}
              className="font-semibold text-emerald-900 underline underline-offset-2"
            >
              Open booking &amp; allocate driver
            </Link>
            <button
              type="button"
              onClick={handleClearCustomer}
              className="font-semibold text-emerald-900 underline underline-offset-2"
            >
              Clear form for next caller
            </button>
          </div>
        </Alert>
      ) : null}

      {submitError ? (
        <Alert tone="error" className="mb-5" onDismiss={() => setSubmitError(null)}>
          {submitError.message}
        </Alert>
      ) : null}

      {/* Top split: New Call Order Booking Form (7 cols) + Live Customer Recognition & History (5 cols) */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <Card className="xl:col-span-7">
          <CardHeader
            title="New Call Order Booking"
            description="Enter customer and trip details. Typing an existing phone number or searching below automatically links the repeat booking."
            action={
              selectedCustomerId || form.customerPhone || form.customerName ? (
                <Button variant="ghost" size="sm" onClick={handleClearCustomer}>
                  New caller
                </Button>
              ) : null
            }
          />

          {/* Quick existing customer search */}
          <div className="relative mt-4 rounded-xl border border-brand-100 bg-brand-50/50 p-3.5">
            <label
              htmlFor="quick-customer-search"
              className="block text-xs font-semibold uppercase tracking-wide text-brand-700"
            >
              Quick Lookup Existing Customer (Name or Phone)
            </label>
            <input
              id="quick-customer-search"
              type="search"
              value={customerSearchQuery}
              onChange={(e) => setCustomerSearchQuery(e.target.value)}
              placeholder="Type customer name or phone number to load existing profile..."
              className="mt-1.5 block w-full rounded-xl border-0 bg-white px-3.5 py-2 text-sm text-navy shadow-sm ring-1 ring-inset ring-brand-200 placeholder:text-slate-400 focus:ring-2 focus:ring-inset focus:ring-brand-600"
            />
            {searchingCustomers ? (
              <p className="mt-1.5 text-xs text-slate-500">Searching customers…</p>
            ) : customerSearchResults.length > 0 ? (
              <ul className="mt-2 divide-y divide-slate-100 rounded-xl border border-brand-100 bg-white shadow-lg">
                {customerSearchResults.map((c) => (
                  <li key={c.id}>
                    <button
                      type="button"
                      onClick={() => selectExistingCustomer(c.id)}
                      className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left text-sm transition hover:bg-brand-50/70"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-navy">{c.fullName}</p>
                        <p className="text-xs text-slate-500">
                          {c.phone || c.email || 'No phone'}
                          {c.lastDestination ? ` · Last: ${c.lastDestination}` : ''}
                        </p>
                      </div>
                      <Badge tone={c.totalBookings > 1 ? 'brand' : 'slate'}>
                        {c.totalBookings} booking{c.totalBookings === 1 ? '' : 's'}
                      </Badge>
                    </button>
                  </li>
                ))}
              </ul>
            ) : customerSearchQuery.trim().length >= 2 && !searchingCustomers ? (
              <p className="mt-1.5 text-xs text-slate-500">
                No existing customer matched "{customerSearchQuery.trim()}". Filling the form below will create one.
              </p>
            ) : null}
          </div>

          <form onSubmit={handleSubmit} className="mt-5 space-y-4" noValidate>
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField
                label="Customer Contact Number *"
                placeholder="e.g. 9876543210 or +91 98765 43210"
                value={form.customerPhone}
                onChange={(e) => updateField('customerPhone', e.target.value)}
                error={fieldErrors.customerPhone}
                description={
                  identifying
                    ? 'Checking customer records…'
                    : matchedCustomer
                      ? `Matched existing profile (${matchedCustomer.fullName} · ${matchedStats?.totalBookings || 0} previous booking${matchedStats?.totalBookings === 1 ? '' : 's'})`
                      : identified?.validPhone && !identified?.found
                        ? 'New contact number — a new customer profile will be created.'
                        : 'Used to automatically detect repeat customers.'
                }
              />

              <TextField
                label="Customer Name *"
                placeholder="Full name"
                value={form.customerName}
                onChange={(e) => updateField('customerName', e.target.value)}
                error={fieldErrors.customerName}
                description={
                  matchedCustomer &&
                  form.customerName.trim() &&
                  form.customerName.trim().toLowerCase() !== matchedCustomer.fullName.toLowerCase()
                    ? `Existing profile name: ${matchedCustomer.fullName}`
                    : undefined
                }
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <TextField
                label="From Date *"
                type="date"
                value={form.fromDate}
                onChange={(e) => updateField('fromDate', e.target.value)}
                error={fieldErrors.fromDate}
              />

              <TextField
                label="Return Date *"
                type="date"
                min={form.fromDate || undefined}
                value={form.returnDate}
                onChange={(e) => updateField('returnDate', e.target.value)}
                error={fieldErrors.returnDate}
              />

              <TextField
                label="Pickup Time *"
                type="time"
                value={form.pickupTime}
                onChange={(e) => updateField('pickupTime', e.target.value)}
                error={fieldErrors.pickupTime}
              />
            </div>

            <TextField
              label="Destination / Travel Location *"
              placeholder="e.g. Ooty, Mysore Palace, Chennai Airport Terminal 1"
              value={form.destinationAddress}
              onChange={(e) => updateField('destinationAddress', e.target.value)}
              error={fieldErrors.destinationAddress}
            />

            {/* Optional trip / vehicle / fare details */}
            <div className="rounded-xl border border-slate-200/90 bg-slate-50/70 p-3.5">
              <button
                type="button"
                onClick={() => setShowOptional((v) => !v)}
                className="flex w-full items-center justify-between text-left text-xs font-semibold uppercase tracking-wide text-slate-600"
              >
                <span>Optional Trip &amp; Vehicle Details (Pickup address, Vehicle, Fare, Notes)</span>
                <span className="text-brand-700">{showOptional ? 'Hide' : 'Show'}</span>
              </button>

              {showOptional ? (
                <div className="mt-3.5 grid gap-4 sm:grid-cols-2">
                  <TextField
                    label="Pickup Location"
                    placeholder="Defaults to Phone / Dispatch Pickup"
                    value={form.pickupAddress}
                    onChange={(e) => updateField('pickupAddress', e.target.value)}
                  />

                  <SelectField
                    label="Assign Vehicle (Optional)"
                    value={form.vehicleId}
                    onChange={(e) => updateField('vehicleId', e.target.value)}
                  >
                    <option value="">Assign later</option>
                    {vehicles.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name} ({v.registrationNumber}) · {formatMoney(v.pricePerDay, v.currencySymbol)}/day
                      </option>
                    ))}
                  </SelectField>

                  <TextField
                    label="Estimated Fare (₹)"
                    type="number"
                    min="0"
                    placeholder="Auto from vehicle or 0"
                    value={form.estimatedFare}
                    onChange={(e) => updateField('estimatedFare', e.target.value)}
                  />

                  <div className="grid grid-cols-2 gap-3">
                    <SelectField
                      label="Payment Method"
                      value={form.paymentMethod}
                      onChange={(e) => updateField('paymentMethod', e.target.value)}
                    >
                      <option value="Cash">Cash</option>
                      <option value="GPay">GPay</option>
                      <option value="UPI">UPI</option>
                      <option value="Card">Card</option>
                    </SelectField>

                    <SelectField
                      label="Initial Status"
                      value={form.bookingStatus}
                      onChange={(e) => updateField('bookingStatus', e.target.value)}
                    >
                      <option value="Confirmed">Confirmed</option>
                      <option value="Pending">Pending</option>
                    </SelectField>
                  </div>

                  <div className="sm:col-span-2">
                    <TextField
                      label="Special Instructions / Call Notes"
                      placeholder="Any landmark, luggage notes, or customer requests"
                      value={form.specialInstructions}
                      onChange={(e) => updateField('specialInstructions', e.target.value)}
                    />
                  </div>
                </div>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <p className="text-xs text-slate-500">
                {matchedCustomer
                  ? `Will be saved as a separate booking linked to ${matchedCustomer.fullName}'s existing profile.`
                  : 'New callers get one profile; repeat bookings automatically link to it.'}
              </p>

              <Button
                type="submit"
                loading={submitting}
                loadingLabel="Creating booking"
              >
                {matchedCustomer ? 'Create Booking Under Existing Profile' : 'Create Call Order Booking'}
              </Button>
            </div>
          </form>
        </Card>

        {/* Right panel: Automatic Customer Profile & Booking History */}
        <Card className="xl:col-span-5" padded={false}>
          <div className="border-b border-slate-100 p-5 sm:p-6">
            <CardHeader
              title="Customer Profile &amp; Booking History"
              description={
                matchedCustomer
                  ? 'Automatically identified from contact details.'
                  : 'Enter a contact number or select a customer to view repeat booking history.'
              }
              action={
                matchedCustomer ? (
                  <Badge tone="brand">
                    {formatNumber(matchedStats?.totalBookings || 0)} total booking
                    {matchedStats?.totalBookings === 1 ? '' : 's'}
                  </Badge>
                ) : null
              }
            />
          </div>

          {identifying && !matchedCustomer ? (
            <SectionSpinner label="Identifying customer" />
          ) : matchedCustomer ? (
            <div className="p-5 sm:p-6">
              {/* Customer identity summary */}
              <div className="rounded-xl border border-brand-200 bg-brand-50/60 p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-brand-700">
                      Existing Customer Profile
                    </p>
                    <h3 className="mt-0.5 text-lg font-bold text-navy">{matchedCustomer.fullName}</h3>
                    <p className="text-sm text-slate-600">{matchedCustomer.phone}</p>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => openHistoryModal(matchedCustomer.id)}
                  >
                    Full History
                  </Button>
                </div>

                <div className="mt-3 grid grid-cols-3 gap-2 border-t border-brand-200/70 pt-3 text-center">
                  <div>
                    <p className="text-xs text-slate-500">Total Booked</p>
                    <p className="text-base font-bold text-navy">
                      {formatNumber(matchedStats?.totalBookings || 0)}x
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Completed</p>
                    <p className="text-base font-bold text-emerald-700">
                      {formatNumber(matchedStats?.completedBookings || 0)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Last Pickup</p>
                    <p className="text-xs font-semibold text-navy">
                      {matchedStats?.lastPickupDate ? formatDate(matchedStats.lastPickupDate) : '--'}
                      {matchedStats?.lastPickupTime
                        ? ` · ${formatTime12h(matchedStats.lastPickupTime)}`
                        : ''}
                    </p>
                  </div>
                </div>
              </div>

              {/* Previous travel destinations */}
              {matchedStats?.uniqueDestinations?.length ? (
                <div className="mt-4">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Previous Travel Destinations
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {matchedStats.uniqueDestinations.map((dest) => (
                      <button
                        key={dest}
                        type="button"
                        onClick={() => updateField('destinationAddress', dest)}
                        title="Click to reuse this destination"
                        className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700 ring-1 ring-slate-200 transition hover:bg-brand-50 hover:text-brand-700 hover:ring-brand-200"
                      >
                        {dest}
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}

              {/* Previous bookings list */}
              <div className="mt-5">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Previous Bookings ({formatNumber(matchedHistory.length)})
                  </p>
                </div>

                {matchedHistory.length === 0 ? (
                  <p className="mt-2 text-sm text-slate-500">No bookings recorded yet.</p>
                ) : (
                  <ul className="mt-2.5 max-h-80 space-y-2.5 overflow-y-auto pr-1">
                    {matchedHistory.map((item) => (
                      <li
                        key={item.id}
                        className="rounded-xl border border-slate-200 bg-white p-3 text-sm transition hover:border-brand-200"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <Link
                            to={`/bookings/${item.id}`}
                            className="font-mono text-xs font-semibold text-brand-700 hover:underline"
                          >
                            {item.bookingCode}
                          </Link>
                          <div className="flex items-center gap-1.5">
                            <Badge tone={item.source === 'call_order' ? 'brand' : 'slate'}>
                              {item.source === 'call_order' ? 'Call Order' : 'App'}
                            </Badge>
                            <Badge tone={BOOKING_STATUS_TONE[item.bookingStatus] || 'slate'}>
                              {item.bookingStatus}
                            </Badge>
                          </div>
                        </div>
                        <p className="mt-1.5 font-medium text-navy">
                          {item.destinationAddress || 'Destination not set'}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-500">
                          From {formatDate(item.fromDate)}
                          {item.returnDate ? ` to ${formatDate(item.returnDate)}` : ''}
                          {item.pickupTime ? ` · Pickup ${formatTime12h(item.pickupTime)}` : ''}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          ) : (
            <EmptyState
              title="No customer selected yet"
              description="Enter a 10-digit customer contact number or use the quick lookup box. Repeat callers will immediately appear here with their full booking history."
            />
          )}
        </Card>
      </div>

      {/* Bottom section: Call Order Bookings & Customer History Directory */}
      <div className="mt-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div
            className="inline-flex rounded-xl bg-white p-1 shadow-sm ring-1 ring-brand-100"
            role="tablist"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'bookings'}
              onClick={() => setActiveTab('bookings')}
              className={`rounded-lg px-4 py-2 text-sm font-semibold transition ${
                activeTab === 'bookings'
                  ? 'bg-brand-600 text-white shadow-sm'
                  : 'text-slate-600 hover:text-navy'
              }`}
            >
              Call Order Bookings
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'customers'}
              onClick={() => setActiveTab('customers')}
              className={`rounded-lg px-4 py-2 text-sm font-semibold transition ${
                activeTab === 'customers'
                  ? 'bg-brand-600 text-white shadow-sm'
                  : 'text-slate-600 hover:text-navy'
              }`}
            >
              Customer Booking History
            </button>
          </div>

          {activeTab === 'bookings' && bookingsData ? (
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <span>{formatNumber(bookingsData.total)} call order bookings</span>
              {repeatCountInPage > 0 ? (
                <Badge tone="brand">{repeatCountInPage} repeat customer rides on page</Badge>
              ) : null}
            </div>
          ) : null}
        </div>

        {activeTab === 'bookings' ? (
          <Card padded={false}>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-5">
              <div>
                <h2 className="text-base font-semibold text-navy">Call Order Bookings</h2>
                <p className="text-sm text-slate-500">
                  Every phone booking created by admins, showing customer repeat count and quick actions.
                </p>
              </div>
              <div className="w-full sm:w-72">
                <TextField
                  placeholder="Search booking, name, phone, destination"
                  value={bookingsSearch}
                  onChange={(e) => setBookingsSearch(e.target.value)}
                />
              </div>
            </div>

            {bookingsLoading && !bookingsData ? (
              <SectionSpinner label="Loading call order bookings" />
            ) : bookingsError ? (
              <ErrorState message={bookingsError.message} onRetry={loadCallBookings} />
            ) : bookingItems.length === 0 ? (
              <EmptyState
                title="No call order bookings yet"
                description="Use the form above to record a booking received over the phone."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="admin-table min-w-full divide-y divide-slate-100 text-sm">
                  <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-5 py-3">Booking</th>
                      <th className="px-5 py-3">Customer</th>
                      <th className="px-5 py-3">From / Return Dates</th>
                      <th className="px-5 py-3">Pickup Time</th>
                      <th className="px-5 py-3">Destination</th>
                      <th className="px-5 py-3">Status</th>
                      <th className="px-5 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {bookingItems.map((booking) => (
                      <tr key={booking.id} className="align-top transition hover:bg-slate-50">
                        <td className="whitespace-nowrap px-5 py-3">
                          <Link
                            to={`/bookings/${booking.id}`}
                            className="font-mono text-xs font-semibold text-brand-700 hover:underline"
                          >
                            {booking.bookingCode}
                          </Link>
                          <p className="mt-0.5 text-xs text-slate-400">
                            {formatRelative(booking.createdAt)}
                          </p>
                        </td>

                        <td className="px-5 py-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="font-medium text-navy">{booking.customerName}</p>
                            {booking.customerBookingCount > 1 ? (
                              <Badge tone="brand">
                                {booking.customerBookingCount} bookings
                              </Badge>
                            ) : null}
                          </div>
                          <p className="text-xs text-slate-500">{booking.customerPhone || '--'}</p>
                        </td>

                        <td className="whitespace-nowrap px-5 py-3">
                          <p className="text-slate-800">
                            {formatDate(booking.hireStartAt || booking.scheduledAt)}
                          </p>
                          <p className="text-xs text-slate-500">
                            to {formatDate(booking.hireEndAt)}
                            {booking.hireDays ? ` (${booking.hireDays}d)` : ''}
                          </p>
                        </td>

                        <td className="whitespace-nowrap px-5 py-3 font-medium text-slate-700">
                          {formatTime12h(booking.pickupTime)}
                        </td>

                        <td className="max-w-xs px-5 py-3">
                          <p className="truncate font-medium text-slate-800" title={booking.destinationAddress}>
                            {booking.destinationAddress}
                          </p>
                          <p className="truncate text-xs text-slate-400" title={booking.pickupAddress}>
                            from {booking.pickupAddress}
                          </p>
                        </td>

                        <td className="whitespace-nowrap px-5 py-3">
                          <Badge tone={BOOKING_STATUS_TONE[booking.bookingStatus] || 'slate'}>
                            {booking.bookingStatus}
                          </Badge>
                          {booking.displayFare > 0 ? (
                            <p className="mt-1 text-xs font-semibold text-slate-700">
                              {formatMoney(booking.displayFare, booking.currencySymbol)}
                            </p>
                          ) : null}
                        </td>

                        <td className="whitespace-nowrap px-5 py-3 text-right">
                          <div className="inline-flex items-center gap-2">
                            {booking.customerId ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openHistoryModal(booking.customerId)}
                                  className="rounded-md bg-slate-100 px-2.5 py-1 text-xs font-semibold text-navy hover:bg-slate-200"
                                >
                                  History
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    selectExistingCustomer(booking.customerId);
                                    window.scrollTo({ top: 0, behavior: 'smooth' });
                                  }}
                                  className="rounded-md bg-brand-50 px-2.5 py-1 text-xs font-semibold text-brand-700 hover:bg-brand-100"
                                >
                                  Book Again
                                </button>
                              </>
                            ) : null}
                            <Link
                              to={`/bookings/${booking.id}`}
                              className="text-xs font-semibold text-brand-700 hover:underline"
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

            {bookingsData ? (
              <Pagination
                page={bookingsData.page}
                limit={bookingsData.limit}
                total={bookingsData.total}
                hasMore={bookingsData.hasMore}
                busy={bookingsLoading}
                onPage={setBookingsPage}
              />
            ) : null}
          </Card>
        ) : (
          <Card padded={false}>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-5">
              <div>
                <h2 className="text-base font-semibold text-navy">Customers &amp; Booking Counts</h2>
                <p className="text-sm text-slate-500">
                  Inspect how many times each customer has booked, previous destinations, dates, and full history.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-navy">
                  <input
                    type="checkbox"
                    checked={onlyRepeat}
                    onChange={(e) => {
                      setCustomersPage(1);
                      setOnlyRepeat(e.target.checked);
                    }}
                    className="h-4 w-4 rounded border-brand-300 text-brand-600 focus:ring-brand-600"
                  />
                  Repeat customers only (2+)
                </label>
                <div className="w-64">
                  <TextField
                    placeholder="Search customer name or phone"
                    value={customersSearch}
                    onChange={(e) => setCustomersSearch(e.target.value)}
                  />
                </div>
              </div>
            </div>

            {customersLoading && !customersData ? (
              <SectionSpinner label="Loading customer booking history" />
            ) : customersError ? (
              <ErrorState message={customersError.message} onRetry={loadCustomersDirectory} />
            ) : customerItems.length === 0 ? (
              <EmptyState
                title="No matching customers"
                description="Customers who have placed bookings will appear here with their booking count and history."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="admin-table min-w-full divide-y divide-slate-100 text-sm">
                  <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-5 py-3">Customer</th>
                      <th className="px-5 py-3">Total Bookings</th>
                      <th className="px-5 py-3">Last Pickup Date &amp; Time</th>
                      <th className="px-5 py-3">Previous Destinations</th>
                      <th className="px-5 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {customerItems.map((c) => (
                      <tr key={c.id} className="align-top transition hover:bg-slate-50">
                        <td className="px-5 py-3">
                          <p className="font-semibold text-navy">{c.fullName}</p>
                          <p className="text-xs text-slate-500">{c.phone || c.email || '--'}</p>
                        </td>

                        <td className="whitespace-nowrap px-5 py-3">
                          <Badge tone={c.totalBookings > 1 ? 'brand' : 'slate'}>
                            {formatNumber(c.totalBookings)} booking{c.totalBookings === 1 ? '' : 's'}
                          </Badge>
                          <p className="mt-1 text-xs text-slate-400">
                            {formatNumber(c.callOrderBookings)} call order
                          </p>
                        </td>

                        <td className="whitespace-nowrap px-5 py-3">
                          <p className="text-slate-800">{formatDate(c.lastPickupDate)}</p>
                          <p className="text-xs text-slate-500">
                            {c.lastPickupTime ? formatTime12h(c.lastPickupTime) : formatRelative(c.lastBookedAt)}
                          </p>
                        </td>

                        <td className="max-w-sm px-5 py-3">
                          <div className="flex flex-wrap gap-1">
                            {(c.recentDestinations || []).slice(0, 3).map((dest) => (
                              <span
                                key={dest}
                                className="inline-block max-w-[14rem] truncate rounded-md bg-slate-100 px-2 py-0.5 text-xs text-slate-700"
                                title={dest}
                              >
                                {dest}
                              </span>
                            ))}
                          </div>
                        </td>

                        <td className="whitespace-nowrap px-5 py-3 text-right">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => openHistoryModal(c.id)}
                              className="rounded-md bg-slate-100 px-2.5 py-1 text-xs font-semibold text-navy hover:bg-slate-200"
                            >
                              View History
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                selectExistingCustomer(c.id);
                                window.scrollTo({ top: 0, behavior: 'smooth' });
                              }}
                              className="rounded-md bg-brand-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-brand-700"
                            >
                              New Booking
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {customersData ? (
              <Pagination
                page={customersData.page}
                limit={customersData.limit}
                total={customersData.total}
                hasMore={customersData.hasMore}
                busy={customersLoading}
                onPage={setCustomersPage}
              />
            ) : null}
          </Card>
        )}
      </div>

      {/* Complete Customer Booking History Modal */}
      {historyModal.open ? (
        <CustomerHistoryModal
          loading={historyModal.loading}
          error={historyModal.error}
          data={historyModal.data}
          onClose={() => setHistoryModal({ open: false, loading: false, error: null, data: null })}
          onBookAgain={(customerId) => {
            setHistoryModal({ open: false, loading: false, error: null, data: null });
            selectExistingCustomer(customerId);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
        />
      ) : null}
    </>
  );
}

function CustomerHistoryModal({ loading, error, data, onClose, onBookAgain }) {
  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const customer = data?.customer;
  const stats = data?.stats;
  const bookings = data?.bookings || [];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="customer-history-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-brand-100 bg-white shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-6 py-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-brand-700">
              Complete Customer Booking History
            </p>
            <h2 id="customer-history-title" className="mt-0.5 text-xl font-bold text-navy">
              {customer ? customer.fullName : 'Loading customer…'}
            </h2>
            {customer ? (
              <p className="text-sm text-slate-500">
                {customer.phone || '--'}
                {customer.email ? ` · ${customer.email}` : ''}
                {customer.createdAt ? ` · Customer since ${formatDate(customer.createdAt)}` : ''}
              </p>
            ) : null}
          </div>

          <div className="flex items-center gap-2">
            {customer ? (
              <Button size="sm" onClick={() => onBookAgain(customer.id)}>
                Book New Ride
              </Button>
            ) : null}
            <Button variant="ghost" size="sm" onClick={onClose}>
              Close
            </Button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          {loading ? (
            <SectionSpinner label="Loading booking history" />
          ) : error ? (
            <ErrorState message={error.message} />
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <StatTile
                  label="Times Booked"
                  value={formatNumber(stats?.totalBookings || 0)}
                  hint={`${formatNumber(stats?.callOrderBookings || 0)} call · ${formatNumber(stats?.appBookings || 0)} app`}
                  tone="brand"
                />
                <StatTile
                  label="Completed"
                  value={formatNumber(stats?.completedBookings || 0)}
                  hint={`${formatNumber(stats?.activeBookings || 0)} active`}
                  tone="green"
                />
                <StatTile
                  label="Cancelled"
                  value={formatNumber(stats?.cancelledBookings || 0)}
                  tone="amber"
                />
                <StatTile
                  label="Total Value"
                  value={formatMoney(stats?.totalSpent || 0)}
                  tone="slate"
                />
              </div>

              {stats?.uniqueDestinations?.length ? (
                <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    All Travel Destinations ({formatNumber(stats.uniqueDestinations.length)})
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {stats.uniqueDestinations.map((dest) => (
                      <span
                        key={dest}
                        className="rounded-full bg-white px-3 py-1 text-xs font-medium text-navy ring-1 ring-slate-200"
                      >
                        {dest}
                      </span>
                    ))}
                  </div>
                </div>
              ) : null}

              <div className="mt-5">
                <h3 className="mb-3 text-sm font-semibold text-navy">
                  All Bookings ({formatNumber(bookings.length)})
                </h3>

                {bookings.length === 0 ? (
                  <EmptyState
                    title="No bookings found"
                    description="This customer has not placed any bookings yet."
                  />
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-slate-200">
                    <table className="admin-table min-w-full divide-y divide-slate-100 text-sm">
                      <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                        <tr>
                          <th className="px-4 py-2.5">Code</th>
                          <th className="px-4 py-2.5">Pickup Date &amp; Time</th>
                          <th className="px-4 py-2.5">Return Date</th>
                          <th className="px-4 py-2.5">Destination</th>
                          <th className="px-4 py-2.5">Vehicle / Fare</th>
                          <th className="px-4 py-2.5">Status</th>
                          <th className="px-4 py-2.5 text-right">Booked On</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 bg-white">
                        {bookings.map((b) => (
                          <tr key={b.id} className="align-top hover:bg-slate-50">
                            <td className="whitespace-nowrap px-4 py-3">
                              <Link
                                to={`/bookings/${b.id}`}
                                onClick={onClose}
                                className="font-mono text-xs font-semibold text-brand-700 hover:underline"
                              >
                                {b.bookingCode}
                              </Link>
                              <div className="mt-1">
                                <Badge tone={b.source === 'call_order' ? 'brand' : 'slate'}>
                                  {b.source === 'call_order' ? 'Call Order' : 'App'}
                                </Badge>
                              </div>
                            </td>
                            <td className="whitespace-nowrap px-4 py-3">
                              <p className="font-medium text-slate-800">{formatDate(b.fromDate)}</p>
                              <p className="text-xs text-slate-500">
                                {b.pickupTime ? formatTime12h(b.pickupTime) : formatDateTime(b.scheduledAt)}
                              </p>
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 text-slate-700">
                              {b.returnDate ? formatDate(b.returnDate) : '--'}
                              {b.days ? (
                                <p className="text-xs text-slate-400">
                                  {b.days} day{b.days === 1 ? '' : 's'}
                                </p>
                              ) : null}
                            </td>
                            <td className="max-w-xs px-4 py-3">
                              <p className="font-medium text-slate-800">{b.destinationAddress}</p>
                              <p className="text-xs text-slate-400">from {b.pickupAddress}</p>
                            </td>
                            <td className="whitespace-nowrap px-4 py-3">
                              <p className="text-slate-700">{b.vehicleName || b.vehicleTypeName || '--'}</p>
                              <p className="text-xs font-semibold text-navy">
                                {formatMoney(b.displayFare, b.currencySymbol)}
                              </p>
                            </td>
                            <td className="whitespace-nowrap px-4 py-3">
                              <Badge tone={BOOKING_STATUS_TONE[b.bookingStatus] || 'slate'}>
                                {b.bookingStatus}
                              </Badge>
                              <div className="mt-1">
                                <Badge tone={PAYMENT_STATUS_TONE[b.paymentStatus] || 'slate'}>
                                  {b.paymentStatus}
                                </Badge>
                              </div>
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 text-right text-xs text-slate-500">
                              {formatDateTime(b.createdAt)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
