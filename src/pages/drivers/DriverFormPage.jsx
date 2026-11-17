import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Card, CardHeader, PageHeader } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { SelectField, TextField } from '../../components/ui/Field';
import { Alert, Badge, ErrorState } from '../../components/ui/Feedback';
import { SectionSpinner } from '../../components/ui/Spinner';
import { api, toApiError, unwrap } from '../../lib/api';
import { formatDateTime } from '../../lib/format';
import {
  DEFAULT_DRIVER_OPTIONS,
  DRIVER_STATUS_LABELS,
  DRIVER_STATUS_TONE,
} from '../../lib/driverConstants';
import { AVAILABILITY_LABELS, labelFor } from '../../lib/vehicleConstants';

/**
 * Save a driver, or edit one. One component for both, because the form is
 * identical and only the submit differs.
 *
 * Unlike the vehicle form there is no multipart path here - a driver record
 * has no photographs - so create and edit both post JSON and the asymmetry
 * that form has to carry does not apply.
 *
 * The Driver ID field may be left blank, in which case the server assigns the
 * next code in the sequence. The placeholder shows what that would be, but it
 * is only a preview: two admins with the form open see the same suggestion, and
 * whoever saves second is told the code is taken.
 */

const EMPTY_FORM = {
  driverId: '',
  fullName: '',
  phone: '',
  alternatePhone: '',
  email: '',
  licenceNumber: '',
  licenceExpiryDate: '',
  dateOfBirth: '',
  joinedOn: '',
  address: '',
  city: '',
  experienceYears: '',
  status: 'available',
  assignedVehicleId: '',
  emergencyContactName: '',
  emergencyContactPhone: '',
  notes: '',
  isActive: true,
};

/** An ISO timestamp as `yyyy-mm-dd`, which is what `<input type="date">` wants. */
function toDateInput(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toISOString().slice(0, 10);
}

export function DriverFormPage() {
  const { driverId } = useParams();
  const navigate = useNavigate();
  const isEdit = Boolean(driverId);

  const [form, setForm] = useState(EMPTY_FORM);
  const [options, setOptions] = useState(DEFAULT_DRIVER_OPTIONS);
  const [driver, setDriver] = useState(null);

  const [loading, setLoading] = useState(isEdit);
  const [saving, setSaving] = useState(false);

  const [error, setError] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});
  const [notice, setNotice] = useState(null);
  const [loadError, setLoadError] = useState(null);

  function update(field, value) {
    setForm((current) => ({ ...current, [field]: value }));
    setFieldErrors((current) => (current[field] ? { ...current, [field]: null } : current));
  }

  // --- Load options and, when editing, the driver --------------------------

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const response = await api.get('/admin/drivers/options');
        if (!cancelled) setOptions(unwrap(response));
      } catch {
        // The fallbacks cover the status dropdown; the vehicle list will be
        // empty, which only costs the optional assignment.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const loadDriver = useCallback(async () => {
    if (!isEdit) return;
    setLoading(true);
    setLoadError(null);
    try {
      const response = await api.get(`/admin/drivers/${driverId}`);
      const loaded = unwrap(response).driver;
      setDriver(loaded);
      setForm({
        driverId: loaded.driverId || '',
        fullName: loaded.fullName || '',
        phone: loaded.phone || '',
        alternatePhone: loaded.alternatePhone || '',
        email: loaded.email || '',
        licenceNumber: loaded.licenceNumber || '',
        licenceExpiryDate: toDateInput(loaded.licenceExpiryDate),
        dateOfBirth: toDateInput(loaded.dateOfBirth),
        joinedOn: toDateInput(loaded.joinedOn),
        address: loaded.address || '',
        city: loaded.city || '',
        experienceYears: loaded.experienceYears == null ? '' : String(loaded.experienceYears),
        status: loaded.status || 'available',
        assignedVehicleId: loaded.assignedVehicle?.id || '',
        emergencyContactName: loaded.emergencyContactName || '',
        emergencyContactPhone: loaded.emergencyContactPhone || '',
        notes: loaded.notes || '',
        isActive: loaded.isActive !== false,
      });
    } catch (caught) {
      setLoadError(toApiError(caught));
    } finally {
      setLoading(false);
    }
  }, [isEdit, driverId]);

  useEffect(() => {
    loadDriver();
  }, [loadDriver]);

  // --- Validation -----------------------------------------------------------

  /**
   * Mirrors backend/src/validators/driver.js for the obvious mistakes, so the
   * common ones are caught without a round trip. The server remains the
   * authority - in particular on the three uniqueness checks, which the
   * browser cannot make.
   */
  function validate() {
    const errors = {};

    if (form.fullName.trim().length < 2) errors.fullName = "Enter the driver's full name.";

    // Deliberately loose: utils/phone.js on the server decides what a valid
    // number is, and duplicating its rules here would mean two answers.
    const digits = form.phone.replace(/\D/g, '');
    if (digits.length < 7) errors.phone = 'Enter the mobile number.';

    if (form.alternatePhone.trim() && form.alternatePhone.replace(/\D/g, '').length < 7) {
      errors.alternatePhone = 'Enter a full number, or leave it blank.';
    }

    if (form.emergencyContactPhone.trim() && form.emergencyContactPhone.replace(/\D/g, '').length < 7) {
      errors.emergencyContactPhone = 'Enter a full number, or leave it blank.';
    }

    if (form.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(form.email.trim())) {
      errors.email = 'Enter a valid email address, or leave it blank.';
    }

    const licence = form.licenceNumber.trim();
    if (licence.replace(/[\s-]/g, '').length < 4) {
      errors.licenceNumber = 'Enter the licence number.';
    } else if (!/^[A-Za-z0-9\s-]+$/.test(licence)) {
      errors.licenceNumber = 'Only letters, numbers, spaces and hyphens.';
    }

    const code = form.driverId.trim();
    if (code && !/^[A-Za-z0-9][A-Za-z0-9-]{1,19}$/.test(code.replace(/\s/g, ''))) {
      errors.driverId = 'Letters, numbers and hyphens only, for example DRV-0007.';
    }

    if (form.experienceYears !== '') {
      const years = Number(form.experienceYears);
      if (!Number.isFinite(years) || years < 0 || years > 60) {
        errors.experienceYears = 'Enter a number between 0 and 60, or leave it blank.';
      }
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  }

  // --- Submit ---------------------------------------------------------------

  /**
   * The request body.
   *
   * On create a blank optional field is omitted, since there is nothing to
   * clear. On edit it is sent as an empty string, which the update schema
   * reads as "clear this" - that is what lets an operator remove a licence
   * expiry date or unassign a vehicle.
   */
  function buildBody() {
    const required = {
      fullName: form.fullName.trim(),
      phone: form.phone.trim(),
      licenceNumber: form.licenceNumber.trim(),
      status: form.status,
      isActive: form.isActive,
    };

    const optional = {
      driverId: form.driverId.trim(),
      alternatePhone: form.alternatePhone.trim(),
      email: form.email.trim(),
      licenceExpiryDate: form.licenceExpiryDate,
      dateOfBirth: form.dateOfBirth,
      joinedOn: form.joinedOn,
      address: form.address.trim(),
      city: form.city.trim(),
      experienceYears: form.experienceYears,
      assignedVehicleId: form.assignedVehicleId,
      emergencyContactName: form.emergencyContactName.trim(),
      emergencyContactPhone: form.emergencyContactPhone.trim(),
      notes: form.notes.trim(),
    };

    const body = { ...required };
    for (const [key, value] of Object.entries(optional)) {
      /**
       * The driver ID is the exception: an empty one on edit would mean
       * "clear it", and the record must always have a code, so it is simply
       * left out when blank.
       */
      if (key === 'driverId' && !value) continue;
      if (isEdit || value !== '') body[key] = value;
    }

    return body;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError(null);
    setNotice(null);

    if (!validate()) {
      // Bring the first problem into view; the form is long enough to push it
      // off screen.
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    setSaving(true);
    try {
      if (isEdit) {
        const response = await api.put(`/admin/drivers/${driverId}`, buildBody());
        const saved = unwrap(response).driver;
        setDriver(saved);
        // The server may have normalised the code or the licence number.
        setForm((current) => ({
          ...current,
          driverId: saved.driverId,
          licenceNumber: saved.licenceNumber,
        }));
        setNotice('Changes saved.');
      } else {
        const response = await api.post('/admin/drivers', buildBody());
        const saved = unwrap(response).driver;
        navigate(`/drivers/${saved.id}`, { replace: true, state: { justCreated: true } });
        return;
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (caught) {
      const apiError = toApiError(caught);
      setError(apiError);

      /**
       * A 409 names the field it clashed on in `details.field`, which the
       * generic `details.fields` map does not carry - without this the
       * operator is told "already taken" with nothing highlighted.
       */
      if (apiError.fields) setFieldErrors(apiError.fields);
      else if (apiError.details?.field) {
        setFieldErrors({ [apiError.details.field]: apiError.message });
      }

      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <>
        <PageHeader title="Driver" />
        <Card>
          <SectionSpinner label="Loading driver" />
        </Card>
      </>
    );
  }

  if (loadError) {
    return (
      <>
        <PageHeader title="Driver" />
        <Card padded={false}>
          <ErrorState
            title={loadError.status === 404 ? 'Driver not found' : 'Could not load this driver'}
            message={loadError.message}
            onRetry={loadError.status === 404 ? null : loadDriver}
          />
          <div className="border-t border-slate-100 px-5 py-3">
            <Link
              to="/drivers"
              className="text-sm font-semibold text-brand-700 underline-offset-2 hover:underline"
            >
              Back to the driver collection
            </Link>
          </div>
        </Card>
      </>
    );
  }

  const vehicles = options.vehicles || [];
  const chosenVehicle = vehicles.find((vehicle) => vehicle.id === form.assignedVehicleId) || null;

  return (
    <>
      <PageHeader
        title={isEdit ? driver?.fullName || 'Edit driver' : 'Add a driver'}
        description={
          isEdit ? (
            <span className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs font-semibold text-slate-700">
                {driver?.driverId}
              </span>
              <Badge tone={DRIVER_STATUS_TONE[driver?.status] || 'slate'}>
                {labelFor(DRIVER_STATUS_LABELS, driver?.status)}
              </Badge>
              {driver?.updatedAt ? (
                <span className="text-xs text-slate-400">
                  Updated {formatDateTime(driver.updatedAt)}
                </span>
              ) : null}
            </span>
          ) : (
            'Save the Driver ID and the driver details. Leave the ID blank and the next one in the sequence is assigned.'
          )
        }
        action={
          <Button variant="secondary" onClick={() => navigate('/drivers')}>
            Back to list
          </Button>
        }
      />

      {notice ? (
        <Alert tone="success" className="mb-4" onDismiss={() => setNotice(null)}>
          {notice}
        </Alert>
      ) : null}

      {error ? (
        <Alert tone="error" className="mb-4" title="Could not save" onDismiss={() => setError(null)}>
          {error.message}
        </Alert>
      ) : null}

      <form onSubmit={handleSubmit} noValidate className="space-y-5">
        <Card>
          <CardHeader
            title="Identity"
            description="The Driver ID is what dispatch reads out and what the search box matches."
          />

          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <TextField
              label="Driver ID"
              hint="Optional"
              value={form.driverId}
              onChange={(event) => update('driverId', event.target.value)}
              error={fieldErrors.driverId}
              placeholder={options.suggestedDriverId || 'DRV-0001'}
              description={
                isEdit
                  ? 'Changing this changes the code dispatch uses.'
                  : `Leave blank to use ${options.suggestedDriverId || 'the next code in the sequence'}.`
              }
              disabled={saving}
              className="font-mono"
            />

            <TextField
              label="Full name"
              value={form.fullName}
              onChange={(event) => update('fullName', event.target.value)}
              error={fieldErrors.fullName}
              placeholder="Ravi Kumar"
              disabled={saving}
              autoFocus={!isEdit}
            />

            <TextField
              label="Mobile number"
              type="tel"
              value={form.phone}
              onChange={(event) => update('phone', event.target.value)}
              error={fieldErrors.phone}
              placeholder="98765 43210"
              description="Stored with the country code; +91 is assumed for a 10-digit number."
              disabled={saving}
            />

            <TextField
              label="Alternate number"
              hint="Optional"
              type="tel"
              value={form.alternatePhone}
              onChange={(event) => update('alternatePhone', event.target.value)}
              error={fieldErrors.alternatePhone}
              disabled={saving}
            />

            <TextField
              label="Email"
              hint="Optional"
              type="email"
              value={form.email}
              onChange={(event) => update('email', event.target.value)}
              error={fieldErrors.email}
              placeholder="ravi@example.com"
              disabled={saving}
            />

            <TextField
              label="Date of birth"
              hint="Optional"
              type="date"
              value={form.dateOfBirth}
              onChange={(event) => update('dateOfBirth', event.target.value)}
              error={fieldErrors.dateOfBirth}
              disabled={saving}
            />
          </div>
        </Card>

        <Card>
          <CardHeader title="Licence" description="Kept on file; the roster flags an expired one." />

          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <TextField
              label="Licence number"
              value={form.licenceNumber}
              onChange={(event) => update('licenceNumber', event.target.value)}
              error={fieldErrors.licenceNumber}
              placeholder="TN 14 20190001234"
              description="Spaces and hyphens are removed automatically."
              disabled={saving}
              className="font-mono"
            />

            <TextField
              label="Licence expires"
              hint="Optional"
              type="date"
              value={form.licenceExpiryDate}
              onChange={(event) => update('licenceExpiryDate', event.target.value)}
              error={fieldErrors.licenceExpiryDate}
              disabled={saving}
            />

            <TextField
              label="Years of experience"
              hint="Optional"
              type="number"
              inputMode="numeric"
              min={0}
              max={60}
              value={form.experienceYears}
              onChange={(event) => update('experienceYears', event.target.value)}
              error={fieldErrors.experienceYears}
              disabled={saving}
            />
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Duty and vehicle"
            description="Which car this driver takes out, and whether they are free right now."
          />

          <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
            <SelectField
              label="Status"
              value={form.status}
              onChange={(event) => update('status', event.target.value)}
              error={fieldErrors.status}
              disabled={saving}
            >
              {(options.statuses || []).map((value) => (
                <option key={value} value={value}>
                  {labelFor(DRIVER_STATUS_LABELS, value)}
                </option>
              ))}
            </SelectField>

            <SelectField
              label="Assigned vehicle"
              hint="Optional"
              value={form.assignedVehicleId}
              onChange={(event) => update('assignedVehicleId', event.target.value)}
              error={fieldErrors.assignedVehicleId}
              disabled={saving}
              className="lg:col-span-2"
            >
              <option value="">Not assigned</option>
              {vehicles.map((vehicle) => (
                <option key={vehicle.id} value={vehicle.id}>
                  {vehicle.name} ({vehicle.registrationNumber}) -{' '}
                  {labelFor(AVAILABILITY_LABELS, vehicle.availabilityStatus)}
                  {!vehicle.isActive ? ' - hidden from app' : ''}
                </option>
              ))}
            </SelectField>
          </div>

          {chosenVehicle ? (
            <p className="mt-3 text-xs text-slate-500">
              {chosenVehicle.name} ({chosenVehicle.registrationNumber}) is currently{' '}
              <span className="font-semibold text-slate-700">
                {labelFor(AVAILABILITY_LABELS, chosenVehicle.availabilityStatus)}
              </span>
              . Assigning a driver does not change that - set a vehicle&apos;s availability on its
              own page.
            </p>
          ) : null}

          <div className="mt-4">
            <label className="flex cursor-pointer items-start gap-3 rounded-lg bg-slate-50 p-3.5 ring-1 ring-inset ring-slate-200">
              <input
                type="checkbox"
                checked={form.isActive}
                onChange={(event) => update('isActive', event.target.checked)}
                disabled={saving}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-600"
              />
              <span className="text-sm">
                <span className="font-medium text-slate-900">Still employed</span>
                <span className="mt-0.5 block text-xs text-slate-500">
                  Unticking keeps the record on file for the audit trail but leaves the driver out
                  of the available count.
                </span>
              </span>
            </label>
          </div>
        </Card>

        <Card>
          <CardHeader title="Contact details" description="Where the driver lives, and who to call." />

          <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
            <TextField
              label="City"
              hint="Optional"
              value={form.city}
              onChange={(event) => update('city', event.target.value)}
              error={fieldErrors.city}
              placeholder="Coimbatore"
              disabled={saving}
            />

            <TextField
              label="Joined on"
              hint="Optional"
              type="date"
              value={form.joinedOn}
              onChange={(event) => update('joinedOn', event.target.value)}
              error={fieldErrors.joinedOn}
              disabled={saving}
            />

            <TextField
              label="Emergency contact"
              hint="Optional"
              value={form.emergencyContactName}
              onChange={(event) => update('emergencyContactName', event.target.value)}
              error={fieldErrors.emergencyContactName}
              placeholder="Lakshmi Kumar"
              disabled={saving}
            />

            <TextField
              label="Emergency contact number"
              hint="Optional"
              type="tel"
              value={form.emergencyContactPhone}
              onChange={(event) => update('emergencyContactPhone', event.target.value)}
              error={fieldErrors.emergencyContactPhone}
              disabled={saving}
            />
          </div>

          <div className="mt-4">
            <label htmlFor="address" className="mb-1.5 block text-sm font-medium text-slate-700">
              Address
            </label>
            <textarea
              id="address"
              rows={3}
              value={form.address}
              onChange={(event) => update('address', event.target.value)}
              disabled={saving}
              placeholder="12, Gandhi Street, Ram Nagar"
              className="block w-full rounded-lg border-0 bg-white px-3.5 py-2.5 text-slate-900 shadow-sm ring-1 ring-inset ring-slate-300 placeholder:text-slate-400 focus:ring-2 focus:ring-inset focus:ring-brand-600 disabled:bg-slate-50 sm:text-sm"
            />
          </div>
        </Card>

        <Card>
          <CardHeader title="Internal notes" description="Never shown to customers." />
          <textarea
            rows={3}
            value={form.notes}
            onChange={(event) => update('notes', event.target.value)}
            disabled={saving}
            placeholder="Prefers airport runs. Night shifts only on weekends."
            className="mt-4 block w-full rounded-lg border-0 bg-white px-3.5 py-2.5 text-slate-900 shadow-sm ring-1 ring-inset ring-slate-300 placeholder:text-slate-400 focus:ring-2 focus:ring-inset focus:ring-brand-600 disabled:bg-slate-50 sm:text-sm"
          />
        </Card>

        <div className="flex flex-wrap items-center justify-end gap-3 pb-4">
          <Button variant="secondary" onClick={() => navigate('/drivers')} disabled={saving}>
            Cancel
          </Button>
          <Button
            type="submit"
            loading={saving}
            loadingLabel="Saving"
            size="lg"
          >
            {isEdit ? 'Save changes' : 'Save driver'}
          </Button>
        </div>
      </form>
    </>
  );
}
