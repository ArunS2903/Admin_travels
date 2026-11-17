/**
 * Enums mirrored from backend/src/constants/admin.js and
 * backend/src/constants/domain.js. Changing a value here without changing it
 * there will silently stop a filter matching.
 */

export const ADMIN_ROLE = {
  SUPER_ADMIN: 'super_admin',
  ADMIN: 'admin',
};

export const ADMIN_ROLE_LABELS = {
  super_admin: 'Super admin',
  admin: 'Admin',
};

export const ADMIN_STATUS = {
  PENDING: 'pending',
  ACTIVE: 'active',
  BLOCKED: 'blocked',
};

export const ADMIN_STATUS_LABELS = {
  pending: 'Pending approval',
  active: 'Active',
  blocked: 'Blocked',
};

/** Tailwind classes per status, so a badge looks the same everywhere. */
export const ADMIN_STATUS_TONE = {
  pending: 'amber',
  active: 'green',
  blocked: 'red',
};

export const ACTIVITY_ACTION_LABELS = {
  register: 'Registered',
  login: 'Signed in',
  logout: 'Signed out',
  booking_created: 'Created a booking',
  booking_cancelled: 'Cancelled a booking',
  profile_updated: 'Updated profile',
  password_changed: 'Changed password',
};

export const BOOKING_STATUS = {
  PENDING: 'Pending',
  CONFIRMED: 'Confirmed',
  DRIVER_ASSIGNED: 'Driver Assigned',
  DRIVER_ARRIVED: 'Driver Arrived',
  IN_PROGRESS: 'In Progress',
  COMPLETED: 'Completed',
  CANCELLED: 'Cancelled',
};

export const BOOKING_STATUS_TONE = {
  Pending: 'amber',
  Confirmed: 'blue',
  'Driver Assigned': 'blue',
  'Driver Arrived': 'blue',
  'In Progress': 'brand',
  Completed: 'green',
  Cancelled: 'red',
};

export const CUSTOMER_STATUS = {
  ACTIVE: 'active',
  SUSPENDED: 'suspended',
  DELETION_REQUESTED: 'deletion_requested',
};

export const CUSTOMER_STATUS_LABELS = {
  active: 'Active',
  suspended: 'Blocked',
  deletion_requested: 'Deletion requested',
};

export const CUSTOMER_STATUS_TONE = {
  active: 'green',
  suspended: 'red',
  deletion_requested: 'amber',
};

export const APP_NAME = import.meta.env.VITE_APP_NAME || 'PP Travels & Cab';
