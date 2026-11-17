/**
 * Mirrors backend/src/constants/vehicle.js, plus the human labels the forms
 * and tables display. The backend also serves its enum lists from
 * GET /admin/vehicles/options; this file supplies the labels and the fallback
 * if that request has not resolved yet.
 */

export const VEHICLE_CATEGORY_LABELS = {
  car: 'Car',
  suv: 'SUV',
  van: 'Van',
  bus: 'Bus',
  bike: 'Bike',
  tempo: 'Tempo',
};

export const FUEL_TYPE_LABELS = {
  petrol: 'Petrol',
  diesel: 'Diesel',
  cng: 'CNG',
  lpg: 'LPG',
  electric: 'Electric',
  hybrid: 'Hybrid',
};

export const TRANSMISSION_LABELS = {
  manual: 'Manual',
  automatic: 'Automatic',
};

export const AVAILABILITY_LABELS = {
  available: 'Available',
  booked: 'Booked',
  under_maintenance: 'Under maintenance',
};

export const AVAILABILITY_TONE = {
  available: 'green',
  booked: 'blue',
  under_maintenance: 'amber',
};

/** Fallbacks, used only until GET /admin/vehicles/options answers. */
export const DEFAULT_OPTIONS = {
  categories: Object.keys(VEHICLE_CATEGORY_LABELS),
  fuelTypes: Object.keys(FUEL_TYPE_LABELS),
  transmissions: Object.keys(TRANSMISSION_LABELS),
  availabilityStatuses: Object.keys(AVAILABILITY_LABELS),
  vehicleTypes: [],
  images: {
    maxPerVehicle: 5,
    maxBytes: 5 * 1024 * 1024,
    maxMegabytes: 5,
    allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
    provider: 'local',
  },
};

/** Turns an enum value into its label, falling back to the raw value. */
export function labelFor(map, value) {
  return map[value] || value || '--';
}

/** Human-readable file size, for the upload list. */
export function formatBytes(bytes) {
  const value = Number(bytes);
  if (!Number.isFinite(value) || value <= 0) return '--';
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${Math.round(value / 1024)} KB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}
