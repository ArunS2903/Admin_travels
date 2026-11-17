/**
 * Mirrors backend/src/constants/driver.js, plus the human labels the form and
 * the roster table display. The backend also serves its status list from
 * GET /admin/drivers/options; this file supplies the labels and the fallback
 * if that request has not resolved yet.
 */

export const DRIVER_STATUS_LABELS = {
  available: 'Available',
  on_trip: 'On trip',
  off_duty: 'Off duty',
  suspended: 'Suspended',
};

/**
 * Badge tones. `on_trip` is blue rather than green so a glance down the status
 * column separates "free now" from "working" without reading the words - the
 * same pairing the vehicle list uses for available and booked.
 */
export const DRIVER_STATUS_TONE = {
  available: 'green',
  on_trip: 'blue',
  off_duty: 'slate',
  suspended: 'red',
};

/** Fallbacks, used only until GET /admin/drivers/options answers. */
export const DEFAULT_DRIVER_OPTIONS = {
  statuses: Object.keys(DRIVER_STATUS_LABELS),
  // Blank means "let the server generate the next code".
  suggestedDriverId: '',
  vehicles: [],
};
