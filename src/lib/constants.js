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

export const ACTIVITY_ACTION = {
  REGISTER: 'register',
  LOGIN: 'login',
  LOGOUT: 'logout',
  BOOKING_CREATED: 'booking_created',
  BOOKING_CANCELLED: 'booking_cancelled',
  PROFILE_UPDATED: 'profile_updated',
  PASSWORD_CHANGED: 'password_changed',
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

export const ACTIVITY_ACTION_TONE = {
  register: 'brand',
  login: 'green',
  logout: 'slate',
  booking_created: 'blue',
  booking_cancelled: 'red',
  profile_updated: 'amber',
  password_changed: 'amber',
};

/** Where the request came from, as parsed from the user agent by the API. */
export const PLATFORM_LABELS = {
  android: 'Android',
  ios: 'iPhone',
  web: 'Web',
  unknown: 'Unknown',
};

/**
 * Privileged admin actions, mirrored from backend/src/constants/admin.js.
 *
 * Phrased in the past tense and from the acting admin's point of view, because
 * that is how an audit row reads: "Super Boss - blocked a customer - Asha Rao".
 */
export const AUDIT_ACTION_LABELS = {
  admin_login: 'Signed in',
  admin_logout: 'Signed out',
  admin_signup: 'Created an account',
  admin_password_reset: 'Reset a password',
  admin_approved: 'Approved an admin',
  admin_blocked: 'Blocked an admin',
  admin_unblocked: 'Unblocked an admin',
  admin_role_changed: 'Changed an admin role',
  admin_contact_changed: 'Changed an admin mobile number',
  admin_deleted: 'Deleted an admin',
  vehicle_created: 'Added a vehicle',
  vehicle_updated: 'Updated a vehicle',
  vehicle_deleted: 'Deleted a vehicle',
  vehicle_images_changed: 'Changed vehicle photos',
  driver_created: 'Added a driver',
  driver_updated: 'Updated a driver',
  driver_deleted: 'Deleted a driver',
  driver_status_changed: 'Changed a driver status',
  booking_status_changed: 'Changed a booking status',
  booking_driver_allocated: 'Allocated a driver',
  booking_driver_released: 'Released a driver',
  booking_payment_verified: 'Verified a payment',
  booking_payment_rejected: 'Rejected a payment',
  call_booking_created: 'Took a phone booking',
  customer_blocked: 'Blocked a customer',
  customer_unblocked: 'Unblocked a customer',
};

/**
 * Audit actions grouped for the filter dropdown, so a list of twenty-five is
 * scannable. The groups are what an operator is actually looking for - "what
 * happened to accounts" rather than an alphabetical run.
 */
export const AUDIT_ACTION_GROUPS = [
  {
    label: 'Sessions',
    actions: ['admin_login', 'admin_logout', 'admin_signup', 'admin_password_reset'],
  },
  {
    label: 'Admin accounts',
    actions: [
      'admin_approved',
      'admin_blocked',
      'admin_unblocked',
      'admin_role_changed',
      'admin_contact_changed',
      'admin_deleted',
    ],
  },
  { label: 'Customers', actions: ['customer_blocked', 'customer_unblocked'] },
  {
    label: 'Bookings',
    actions: [
      'booking_status_changed',
      'booking_driver_allocated',
      'booking_driver_released',
      'booking_payment_verified',
      'booking_payment_rejected',
      'call_booking_created',
    ],
  },
  {
    label: 'Fleet',
    actions: [
      'vehicle_created',
      'vehicle_updated',
      'vehicle_deleted',
      'vehicle_images_changed',
      'driver_created',
      'driver_updated',
      'driver_deleted',
      'driver_status_changed',
    ],
  },
];

/** A tone per audit action, so a destructive row is not the same grey as a login. */
export const AUDIT_ACTION_TONE = {
  admin_blocked: 'red',
  admin_deleted: 'red',
  customer_blocked: 'red',
  booking_payment_rejected: 'red',
  vehicle_deleted: 'red',
  driver_deleted: 'red',
  admin_approved: 'green',
  admin_unblocked: 'green',
  customer_unblocked: 'green',
  booking_payment_verified: 'green',
  admin_login: 'slate',
  admin_logout: 'slate',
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

/**
 * The two series colours for the activity chart.
 *
 * Blue is the interface's own brand-600; the orange is its counterpart rather
 * than a second blue, because the pair has to stay distinguishable to a
 * colour-blind reader - these two are 25 Delta E apart under protanopia and
 * deuteranopia, where blue and green or blue and teal collapse together.
 */
export const CHART_SERIES = {
  ACTIVE: '#1455B8',
  SIGNUPS: '#C2410C',
};

export const APP_NAME = import.meta.env.VITE_APP_NAME || 'PP Track';
