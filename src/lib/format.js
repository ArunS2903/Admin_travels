/**
 * Display helpers. Everything here is presentation only - no money is ever
 * recomputed in the browser, because the backend is the authority on fares
 * (see backend/src/services/fare.service.js).
 */

const DATE_TIME = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
});

const DATE_ONLY = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });

export function formatDateTime(value) {
  if (!value) return '--';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '--' : DATE_TIME.format(date);
}

export function formatDate(value) {
  if (!value) return '--';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '--' : DATE_ONLY.format(date);
}

/** "3 minutes ago" / "in 2 hours", falling back to an absolute date past a week. */
export function formatRelative(value) {
  if (!value) return '--';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '--';

  const diffMs = date.getTime() - Date.now();
  const absSeconds = Math.abs(diffMs) / 1000;

  if (absSeconds < 45) return 'just now';
  if (absSeconds > 7 * 24 * 60 * 60) return DATE_ONLY.format(date);

  const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });
  const units = [
    ['day', 24 * 60 * 60],
    ['hour', 60 * 60],
    ['minute', 60],
    ['second', 1],
  ];

  for (const [unit, seconds] of units) {
    if (absSeconds >= seconds) {
      return rtf.format(Math.round(diffMs / 1000 / seconds), unit);
    }
  }
  return 'just now';
}

/**
 * Money, using the symbol the backend sent with the amount rather than a
 * locale guess - the fare breakdown carries its own currencySymbol.
 */
export function formatMoney(amount, symbol = '₹') {
  const value = Number(amount);
  if (!Number.isFinite(value)) return `${symbol}0`;
  return `${symbol}${value.toLocaleString(undefined, {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}

export function formatNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number.toLocaleString() : '0';
}

/** mm:ss, for the OTP resend countdown. */
export function formatCountdown(totalSeconds) {
  const safe = Math.max(0, Math.floor(totalSeconds || 0));
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

/** Two initials for an avatar circle. */
export function initialsOf(name) {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!parts.length) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}
