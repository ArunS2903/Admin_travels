/**
 * Mirrors backend/src/constants/domain.js, plus the human labels and badge
 * tones the bookings table and detail page display.
 *
 * The backend also serves its own vocabularies from
 * GET /admin/bookings/options; this file supplies the labels and the fallback
 * for before that request resolves. Changing a *value* here is a breaking API
 * change - the strings are what the server stores.
 */

export const BOOKING_STATUS = {
  PENDING: 'Pending',
  CONFIRMED: 'Confirmed',
  DRIVER_ASSIGNED: 'Driver Assigned',
  DRIVER_ARRIVED: 'Driver Arrived',
  IN_PROGRESS: 'In Progress',
  COMPLETED: 'Completed',
  CANCELLED: 'Cancelled',
};

/**
 * Badge tones for the status column.
 *
 * Amber is "waiting on us", blue is "running", green is "done", red is "not
 * happening". An operator scanning the column should be able to find the rows
 * that need them without reading the words, which is why Pending is the only
 * amber one.
 */
export const BOOKING_STATUS_TONE = {
  [BOOKING_STATUS.PENDING]: 'amber',
  [BOOKING_STATUS.CONFIRMED]: 'brand',
  [BOOKING_STATUS.DRIVER_ASSIGNED]: 'blue',
  [BOOKING_STATUS.DRIVER_ARRIVED]: 'blue',
  [BOOKING_STATUS.IN_PROGRESS]: 'blue',
  [BOOKING_STATUS.COMPLETED]: 'green',
  [BOOKING_STATUS.CANCELLED]: 'red',
};

export const PAYMENT_STATUS = {
  UNPAID: 'Unpaid',
  PENDING: 'Pending',
  AWAITING_VERIFICATION: 'Awaiting Verification',
  PAID: 'Paid',
  FAILED: 'Failed',
  REFUNDED: 'Refunded',
};

export const PAYMENT_STATUS_TONE = {
  [PAYMENT_STATUS.UNPAID]: 'amber',
  [PAYMENT_STATUS.PENDING]: 'slate',
  // Amber, because this one is a queue item: somebody has to check a bank line.
  [PAYMENT_STATUS.AWAITING_VERIFICATION]: 'amber',
  [PAYMENT_STATUS.PAID]: 'green',
  [PAYMENT_STATUS.FAILED]: 'red',
  [PAYMENT_STATUS.REFUNDED]: 'blue',
};

/**
 * Whether a driver is on a booking. Derived server-side from the driver
 * snapshot and sent as a string, so the panel and the mobile app phrase it the
 * same way.
 */
export const DRIVER_ALLOCATION_STATUS = {
  NOT_ALLOCATED: 'Not Allocated',
  ALLOCATED: 'Allocated',
};

export const DRIVER_ALLOCATION_TONE = {
  [DRIVER_ALLOCATION_STATUS.NOT_ALLOCATED]: 'amber',
  [DRIVER_ALLOCATION_STATUS.ALLOCATED]: 'green',
};

/** Fallbacks, used only until GET /admin/bookings/options answers. */
export const DEFAULT_BOOKING_OPTIONS = {
  bookingStatuses: Object.values(BOOKING_STATUS),
  paymentStatuses: Object.values(PAYMENT_STATUS),
  paymentMethods: ['GPay', 'Cash'],
  bookingTypes: ['hire', 'trip'],
};

export function isAllocated(booking) {
  return booking?.driverAllocationStatus === DRIVER_ALLOCATION_STATUS.ALLOCATED;
}
