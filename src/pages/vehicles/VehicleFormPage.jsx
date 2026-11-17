import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Card, CardHeader, PageHeader } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { SelectField, TextField } from '../../components/ui/Field';
import { Alert, Badge, ErrorState } from '../../components/ui/Feedback';
import { SectionSpinner } from '../../components/ui/Spinner';
import { ImageUploader } from '../../components/vehicles/ImageUploader';
import { GalleryManager } from '../../components/vehicles/GalleryManager';
import { api, toApiError, unwrap } from '../../lib/api';
import { formatDateTime } from '../../lib/format';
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
 * Create and edit a vehicle. One component for both, because the form is
 * identical and only the submit differs.
 *
 * The photo handling is deliberately asymmetric between the two modes, and
 * that is the main thing to understand here:
 *
 *   creating - photos are held in browser memory and posted with the vehicle
 *              as one multipart request, so there is no half-made vehicle if
 *              the operator abandons the form
 *   editing  - the vehicle already exists, so each photo action is its own
 *              immediate API call (add / delete / set cover / reorder) and the
 *              server's response replaces local state
 *
 * That is why `GalleryManager` only appears in edit mode: reordering photos
 * that have no ids yet would have nothing to send.
 */

const EMPTY_FORM = {
  name: '',
  brand: '',
  model: '',
  year: String(new Date().getFullYear()),
  category: 'car',
  registrationNumber: '',
  seatingCapacity: '4',
  fuelType: 'petrol',
  transmission: 'manual',
  description: '',
  features: '',
  pricePerDay: '',
  pricePerKm: '',
  securityDeposit: '',
  availabilityStatus: 'available',
  vehicleTypeId: '',
  isActive: true,
  notes: '',
};

export function VehicleFormPage() {
  const { vehicleId } = useParams();
  const navigate = useNavigate();
  const isEdit = Boolean(vehicleId);

  const [form, setForm] = useState(EMPTY_FORM);
  const [options, setOptions] = useState(DEFAULT_OPTIONS);
  const [vehicle, setVehicle] = useState(null);

  const [newFiles, setNewFiles] = useState([]);
  const [loading, setLoading] = useState(isEdit);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [galleryBusy, setGalleryBusy] = useState(false);

  const [error, setError] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});
  const [notice, setNotice] = useState(null);
  const [loadError, setLoadError] = useState(null);

  const imageLimits = options.images || DEFAULT_OPTIONS.images;

  function update(field, value) {
    setForm((current) => ({ ...current, [field]: value }));
    setFieldErrors((current) => (current[field] ? { ...current, [field]: null } : current));
  }

  // --- Load options and, when editing, the vehicle --------------------------

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const response = await api.get('/admin/vehicles/options');
        if (!cancelled) setOptions(unwrap(response));
      } catch {
        // Fallbacks cover the dropdowns.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const loadVehicle = useCallback(async () => {
    if (!isEdit) return;
    setLoading(true);
    setLoadError(null);
    try {
      const response = await api.get(`/admin/vehicles/${vehicleId}`);
      const loaded = unwrap(response).vehicle;
      setVehicle(loaded);
      setForm({
        name: loaded.name || '',
        brand: loaded.brand || '',
        model: loaded.model || '',
        year: String(loaded.year ?? ''),
        category: loaded.category || 'car',
        registrationNumber: loaded.registrationNumber || '',
        seatingCapacity: String(loaded.seatingCapacity ?? ''),
        fuelType: loaded.fuelType || 'petrol',
        transmission: loaded.transmission || 'manual',
        description: loaded.description || '',
        // The API returns an array; the textarea wants one per line.
        features: (loaded.features || []).join('\n'),
        pricePerDay: String(loaded.pricePerDay ?? ''),
        pricePerKm: loaded.pricePerKm == null ? '' : String(loaded.pricePerKm),
        securityDeposit: loaded.securityDeposit ? String(loaded.securityDeposit) : '',
        availabilityStatus: loaded.availabilityStatus || 'available',
        vehicleTypeId: loaded.vehicleType?.id || '',
        isActive: loaded.isActive !== false,
        notes: loaded.notes || '',
      });
    } catch (caught) {
      setLoadError(toApiError(caught));
    } finally {
      setLoading(false);
    }
  }, [isEdit, vehicleId]);

  useEffect(() => {
    loadVehicle();
  }, [loadVehicle]);

  // --- Validation -----------------------------------------------------------

  /** Mirrors backend/src/validators/vehicle.js for the obvious mistakes. */
  function validate() {
    const errors = {};
    const currentYear = new Date().getFullYear();

    if (form.name.trim().length < 2) errors.name = 'Enter a name for this vehicle.';
    if (!form.brand.trim()) errors.brand = 'Brand is required.';
    if (!form.model.trim()) errors.model = 'Model is required.';

    const year = Number(form.year);
    if (!Number.isInteger(year) || year < 1980 || year > currentYear + 1) {
      errors.year = `Enter a year between 1980 and ${currentYear + 1}.`;
    }

    const plate = form.registrationNumber.trim();
    if (plate.replace(/[\s-]/g, '').length < 4) {
      errors.registrationNumber = 'Enter the registration number.';
    } else if (!/^[A-Za-z0-9\s-]+$/.test(plate)) {
      errors.registrationNumber = 'Only letters, numbers, spaces and hyphens.';
    }

    const seats = Number(form.seatingCapacity);
    if (!Number.isInteger(seats) || seats < 1 || seats > 80) {
      errors.seatingCapacity = 'Enter a seat count between 1 and 80.';
    }

    const perDay = Number(form.pricePerDay);
    if (!Number.isFinite(perDay) || perDay < 0 || form.pricePerDay === '') {
      errors.pricePerDay = 'Enter the price per day.';
    }

    if (form.pricePerKm !== '' && (!Number.isFinite(Number(form.pricePerKm)) || Number(form.pricePerKm) < 0)) {
      errors.pricePerKm = 'Enter a number, or leave it blank.';
    }

    if (
      form.securityDeposit !== '' &&
      (!Number.isFinite(Number(form.securityDeposit)) || Number(form.securityDeposit) < 0)
    ) {
      errors.securityDeposit = 'Enter a number, or leave it blank.';
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  }

  /** Features from the textarea: one per line, or comma separated. */
  const featureList = useMemo(
    () =>
      form.features
        .split(/[\n,]/)
        .map((feature) => feature.trim())
        .filter(Boolean),
    [form.features]
  );

  // --- Submit ---------------------------------------------------------------

  async function handleSubmit(event) {
    event.preventDefault();
    setError(null);
    setNotice(null);

    if (!validate()) {
      // Bring the first problem into view; a long form can push it off screen.
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    setSaving(true);
    try {
      if (isEdit) {
        // JSON, because photos are managed separately once the vehicle exists.
        const response = await api.put(`/admin/vehicles/${vehicleId}`, {
          name: form.name.trim(),
          brand: form.brand.trim(),
          model: form.model.trim(),
          year: Number(form.year),
          category: form.category,
          registrationNumber: form.registrationNumber.trim(),
          seatingCapacity: Number(form.seatingCapacity),
          fuelType: form.fuelType,
          transmission: form.transmission,
          description: form.description.trim(),
          features: featureList,
          pricePerDay: Number(form.pricePerDay),
          pricePerKm: form.pricePerKm === '' ? undefined : Number(form.pricePerKm),
          securityDeposit: form.securityDeposit === '' ? undefined : Number(form.securityDeposit),
          availabilityStatus: form.availabilityStatus,
          vehicleTypeId: form.vehicleTypeId || undefined,
          isActive: form.isActive,
          notes: form.notes.trim(),
        });

        setVehicle(unwrap(response).vehicle);
        setNotice('Changes saved. The customer app sees them immediately.');
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } else {
        // Multipart, so the vehicle and its photos arrive together.
        const body = new FormData();
        body.append('name', form.name.trim());
        body.append('brand', form.brand.trim());
        body.append('model', form.model.trim());
        body.append('year', form.year);
        body.append('category', form.category);
        body.append('registrationNumber', form.registrationNumber.trim());
        body.append('seatingCapacity', form.seatingCapacity);
        body.append('fuelType', form.fuelType);
        body.append('transmission', form.transmission);
        body.append('description', form.description.trim());
        // JSON, so a feature containing a comma survives.
        body.append('features', JSON.stringify(featureList));
        body.append('pricePerDay', form.pricePerDay);
        if (form.pricePerKm !== '') body.append('pricePerKm', form.pricePerKm);
        if (form.securityDeposit !== '') body.append('securityDeposit', form.securityDeposit);
        body.append('availabilityStatus', form.availabilityStatus);
        if (form.vehicleTypeId) body.append('vehicleTypeId', form.vehicleTypeId);
        body.append('isActive', String(form.isActive));
        if (form.notes.trim()) body.append('notes', form.notes.trim());

        for (const file of newFiles) body.append('images', file);

        // The request interceptor strips Content-Type for FormData, so the
        // browser sets the multipart boundary itself.
        const response = await api.post('/admin/vehicles', body);

        const saved = unwrap(response).vehicle;
        navigate(`/vehicles/${saved.id}`, {
          replace: true,
          state: { justCreated: true },
        });
      }
    } catch (caught) {
      const apiError = toApiError(caught);
      setError(apiError);
      if (apiError.fields) setFieldErrors(apiError.fields);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setSaving(false);
    }
  }

  // --- Photo actions, edit mode only ---------------------------------------

  async function uploadNewFiles() {
    if (!newFiles.length) return;
    setUploading(true);
    setError(null);
    try {
      const body = new FormData();
      for (const file of newFiles) body.append('images', file);

      const response = await api.post(`/admin/vehicles/${vehicleId}/images`, body);
      setVehicle(unwrap(response).vehicle);
      setNewFiles([]);
      setNotice('Photos uploaded.');
    } catch (caught) {
      setError(toApiError(caught));
    } finally {
      setUploading(false);
    }
  }

  /** Wraps a gallery action so every one reports errors the same way. */
  function galleryAction(request) {
    return async () => {
      setGalleryBusy(true);
      setError(null);
      try {
        const response = await request();
        setVehicle(unwrap(response).vehicle);
      } catch (caught) {
        setError(toApiError(caught));
      } finally {
        setGalleryBusy(false);
      }
    };
  }

  if (loading) {
    return (
      <>
        <PageHeader title="Vehicle" />
        <Card>
          <SectionSpinner label="Loading vehicle" />
        </Card>
      </>
    );
  }

  if (loadError) {
    return (
      <>
        <PageHeader title="Vehicle" />
        <Card padded={false}>
          <ErrorState
            title={loadError.status === 404 ? 'Vehicle not found' : 'Could not load this vehicle'}
            message={loadError.message}
            onRetry={loadError.status === 404 ? null : loadVehicle}
          />
          <div className="border-t border-slate-100 px-5 py-3">
            <Link
              to="/vehicles"
              className="text-sm font-semibold text-brand-700 underline-offset-2 hover:underline"
            >
              Back to all vehicles
            </Link>
          </div>
        </Card>
      </>
    );
  }

  const existingImages = vehicle?.images || [];

  return (
    <>
      <PageHeader
        title={isEdit ? vehicle?.name || 'Edit vehicle' : 'Add a vehicle'}
        description={
          isEdit ? (
            <span className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs font-semibold text-slate-700">
                {vehicle?.registrationNumber}
              </span>
              <Badge tone={AVAILABILITY_TONE[vehicle?.availabilityStatus] || 'slate'}>
                {labelFor(AVAILABILITY_LABELS, vehicle?.availabilityStatus)}
              </Badge>
              {vehicle?.updatedAt ? (
                <span className="text-xs text-slate-400">
                  Updated {formatDateTime(vehicle.updatedAt)}
                </span>
              ) : null}
            </span>
          ) : (
            'Add the details and up to 5 photos. It appears in the customer app as soon as it is saved.'
          )
        }
        action={
          <Button variant="secondary" onClick={() => navigate('/vehicles')}>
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
          <CardHeader title="Identity" description="What this vehicle is, and its plate." />

          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <TextField
              label="Display name"
              value={form.name}
              onChange={(event) => update('name', event.target.value)}
              error={fieldErrors.name}
              placeholder="Swift Dzire"
              description="Shown to customers."
              disabled={saving}
              autoFocus
            />

            <TextField
              label="Brand"
              value={form.brand}
              onChange={(event) => update('brand', event.target.value)}
              error={fieldErrors.brand}
              placeholder="Maruti"
              disabled={saving}
            />

            <TextField
              label="Model"
              value={form.model}
              onChange={(event) => update('model', event.target.value)}
              error={fieldErrors.model}
              placeholder="Dzire VXi"
              disabled={saving}
            />

            <TextField
              label="Year"
              type="number"
              inputMode="numeric"
              min={1980}
              max={new Date().getFullYear() + 1}
              value={form.year}
              onChange={(event) => update('year', event.target.value)}
              error={fieldErrors.year}
              disabled={saving}
            />

            <TextField
              label="Registration number"
              value={form.registrationNumber}
              onChange={(event) => update('registrationNumber', event.target.value)}
              error={fieldErrors.registrationNumber}
              placeholder="TN 01 AB 1234"
              description="Spaces and hyphens are removed automatically."
              disabled={saving}
              className="font-mono"
            />

            <SelectField
              label="Category"
              value={form.category}
              onChange={(event) => update('category', event.target.value)}
              error={fieldErrors.category}
              disabled={saving}
            >
              {options.categories.map((value) => (
                <option key={value} value={value}>
                  {labelFor(VEHICLE_CATEGORY_LABELS, value)}
                </option>
              ))}
            </SelectField>
          </div>
        </Card>

        <Card>
          <CardHeader title="Specification" />

          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <TextField
              label="Seating capacity"
              type="number"
              inputMode="numeric"
              min={1}
              max={80}
              value={form.seatingCapacity}
              onChange={(event) => update('seatingCapacity', event.target.value)}
              error={fieldErrors.seatingCapacity}
              disabled={saving}
            />

            <SelectField
              label="Fuel type"
              value={form.fuelType}
              onChange={(event) => update('fuelType', event.target.value)}
              error={fieldErrors.fuelType}
              disabled={saving}
            >
              {options.fuelTypes.map((value) => (
                <option key={value} value={value}>
                  {labelFor(FUEL_TYPE_LABELS, value)}
                </option>
              ))}
            </SelectField>

            <SelectField
              label="Transmission"
              value={form.transmission}
              onChange={(event) => update('transmission', event.target.value)}
              error={fieldErrors.transmission}
              disabled={saving}
            >
              {options.transmissions.map((value) => (
                <option key={value} value={value}>
                  {labelFor(TRANSMISSION_LABELS, value)}
                </option>
              ))}
            </SelectField>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div>
              <label
                htmlFor="description"
                className="mb-1.5 block text-sm font-medium text-slate-700"
              >
                Description
              </label>
              <textarea
                id="description"
                rows={4}
                value={form.description}
                onChange={(event) => update('description', event.target.value)}
                disabled={saving}
                placeholder="Clean sedan, good for city trips and airport runs."
                className="block w-full rounded-lg border-0 bg-white px-3.5 py-2.5 text-slate-900 shadow-sm ring-1 ring-inset ring-slate-300 placeholder:text-slate-400 focus:ring-2 focus:ring-inset focus:ring-brand-600 disabled:bg-slate-50 sm:text-sm"
              />
            </div>

            <div>
              <label htmlFor="features" className="mb-1.5 block text-sm font-medium text-slate-700">
                Features
              </label>
              <textarea
                id="features"
                rows={4}
                value={form.features}
                onChange={(event) => update('features', event.target.value)}
                disabled={saving}
                placeholder={'AC\nBluetooth\nUSB charging'}
                className="block w-full rounded-lg border-0 bg-white px-3.5 py-2.5 text-slate-900 shadow-sm ring-1 ring-inset ring-slate-300 placeholder:text-slate-400 focus:ring-2 focus:ring-inset focus:ring-brand-600 disabled:bg-slate-50 sm:text-sm"
              />
              <p className="mt-1.5 text-xs text-slate-500">
                One per line. {featureList.length} feature{featureList.length === 1 ? '' : 's'}.
              </p>
            </div>
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Pricing and availability"
            description="Price per kilometre and the deposit are optional."
          />

          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <TextField
              label="Price per day"
              type="number"
              inputMode="decimal"
              min={0}
              step="any"
              value={form.pricePerDay}
              onChange={(event) => update('pricePerDay', event.target.value)}
              error={fieldErrors.pricePerDay}
              placeholder="2200"
              disabled={saving}
            />

            <TextField
              label="Price per km"
              hint="Optional"
              type="number"
              inputMode="decimal"
              min={0}
              step="any"
              value={form.pricePerKm}
              onChange={(event) => update('pricePerKm', event.target.value)}
              error={fieldErrors.pricePerKm}
              placeholder="14"
              disabled={saving}
            />

            <TextField
              label="Security deposit"
              hint="Optional"
              type="number"
              inputMode="decimal"
              min={0}
              step="any"
              value={form.securityDeposit}
              onChange={(event) => update('securityDeposit', event.target.value)}
              error={fieldErrors.securityDeposit}
              placeholder="3000"
              disabled={saving}
            />

            <SelectField
              label="Availability"
              value={form.availabilityStatus}
              onChange={(event) => update('availabilityStatus', event.target.value)}
              disabled={saving}
            >
              {options.availabilityStatuses.map((value) => (
                <option key={value} value={value}>
                  {labelFor(AVAILABILITY_LABELS, value)}
                </option>
              ))}
            </SelectField>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
            <SelectField
              label="Bookable category"
              hint="Optional"
              value={form.vehicleTypeId}
              onChange={(event) => update('vehicleTypeId', event.target.value)}
              disabled={saving}
            >
              <option value="">Not assigned</option>
              {(options.vehicleTypes || []).map((type) => (
                <option key={type.id} value={type.id}>
                  {type.name} ({type.code}){!type.isActive ? ' - inactive' : ''}
                </option>
              ))}
            </SelectField>

            <div className="flex items-end">
              <label className="flex cursor-pointer items-start gap-3 rounded-lg bg-slate-50 p-3.5 ring-1 ring-inset ring-slate-200">
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(event) => update('isActive', event.target.checked)}
                  disabled={saving}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-600"
                />
                <span className="text-sm">
                  <span className="font-medium text-slate-900">Visible in the customer app</span>
                  <span className="mt-0.5 block text-xs text-slate-500">
                    Unticking hides this vehicle from the app entirely, whatever its availability.
                  </span>
                </span>
              </label>
            </div>
          </div>

          <p className="mt-4 rounded-lg bg-brand-50 p-3 text-xs text-brand-900 ring-1 ring-inset ring-brand-200">
            Trip fares for the taxi flow still come from the category&apos;s price list
            (base fare + per-km + per-minute), which the backend computes. The per-day and per-km
            figures here describe this vehicle&apos;s rental rate.
          </p>
        </Card>

        <Card>
          <CardHeader
            title="Photos"
            description={`Up to ${imageLimits.maxPerVehicle} photos, ${imageLimits.maxMegabytes} MB each. JPG, PNG or WEBP.`}
            action={
              isEdit && newFiles.length ? (
                <Button
                  size="sm"
                  onClick={uploadNewFiles}
                  loading={uploading}
                  loadingLabel="Uploading"
                >
                  Upload {newFiles.length} photo{newFiles.length === 1 ? '' : 's'}
                </Button>
              ) : null
            }
          />

          <div className="mt-4 space-y-5">
            <ImageUploader
              files={newFiles}
              onChange={setNewFiles}
              existingCount={existingImages.length}
              maxImages={imageLimits.maxPerVehicle}
              maxBytes={imageLimits.maxBytes}
              allowedMimeTypes={imageLimits.allowedMimeTypes}
              disabled={saving || uploading}
            />

            {isEdit ? (
              <div>
                <h3 className="mb-2 text-sm font-semibold text-slate-900">
                  Saved photos ({existingImages.length})
                </h3>
                <p className="mb-3 text-xs text-slate-500">
                  The cover photo is what the app shows in a list. Use the arrows to reorder, or
                  drag a photo.
                </p>

                <GalleryManager
                  images={existingImages}
                  busy={galleryBusy}
                  onSetPrimary={(imageId) =>
                    galleryAction(() =>
                      api.patch(`/admin/vehicles/${vehicleId}/images/${imageId}/primary`)
                    )()
                  }
                  onDelete={(imageId) =>
                    galleryAction(() =>
                      api.delete(`/admin/vehicles/${vehicleId}/images/${imageId}`)
                    )()
                  }
                  onReorder={(imageIds) =>
                    galleryAction(() =>
                      api.patch(`/admin/vehicles/${vehicleId}/images/reorder`, { imageIds })
                    )()
                  }
                />
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                The first photo becomes the cover. You can change the cover and the order after
                saving.
              </p>
            )}
          </div>
        </Card>

        <Card>
          <CardHeader title="Internal notes" description="Never shown to customers." />
          <textarea
            rows={3}
            value={form.notes}
            onChange={(event) => update('notes', event.target.value)}
            disabled={saving}
            placeholder="Servicing due in March. Spare key with the depot."
            className="mt-4 block w-full rounded-lg border-0 bg-white px-3.5 py-2.5 text-slate-900 shadow-sm ring-1 ring-inset ring-slate-300 placeholder:text-slate-400 focus:ring-2 focus:ring-inset focus:ring-brand-600 disabled:bg-slate-50 sm:text-sm"
          />
        </Card>

        <div className="flex flex-wrap items-center justify-end gap-3 pb-4">
          <Button variant="secondary" onClick={() => navigate('/vehicles')} disabled={saving}>
            Cancel
          </Button>
          <Button
            type="submit"
            loading={saving}
            loadingLabel={isEdit ? 'Saving' : 'Creating'}
            size="lg"
          >
            {isEdit ? 'Save changes' : 'Create vehicle'}
          </Button>
        </div>
      </form>
    </>
  );
}
