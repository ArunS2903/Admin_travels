/**
 * Alerts, badges, and the empty / error states every list page needs.
 */

const ALERT_TONES = {
  error: {
    wrapper: 'bg-red-50 text-red-800 ring-red-200',
    icon: 'text-red-500',
  },
  success: {
    wrapper: 'bg-green-50 text-green-800 ring-green-200',
    icon: 'text-green-600',
  },
  warning: {
    wrapper: 'bg-amber-50 text-amber-900 ring-amber-200',
    icon: 'text-amber-500',
  },
  info: {
    wrapper: 'bg-brand-50 text-brand-900 ring-brand-200',
    icon: 'text-brand-500',
  },
};

function AlertIcon({ tone }) {
  if (tone === 'success') {
    return (
      <svg viewBox="0 0 20 20" fill="currentColor" className="h-5 w-5" aria-hidden="true">
        <path
          fillRule="evenodd"
          d="M10 18a8 8 0 1 0 0-16 8 8 0 0 0 0 16Zm3.86-9.9a.75.75 0 0 0-1.22-.86l-3.24 4.53-1.62-1.62a.75.75 0 0 0-1.06 1.06l2.25 2.25a.75.75 0 0 0 1.14-.09l3.75-5.25Z"
          clipRule="evenodd"
        />
      </svg>
    );
  }
  if (tone === 'error') {
    return (
      <svg viewBox="0 0 20 20" fill="currentColor" className="h-5 w-5" aria-hidden="true">
        <path
          fillRule="evenodd"
          d="M10 18a8 8 0 1 0 0-16 8 8 0 0 0 0 16ZM9.25 6a.75.75 0 0 1 1.5 0v4.5a.75.75 0 0 1-1.5 0V6Zm.75 7a1 1 0 1 0 0 2 1 1 0 0 0 0-2Z"
          clipRule="evenodd"
        />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 20 20" fill="currentColor" className="h-5 w-5" aria-hidden="true">
      <path
        fillRule="evenodd"
        d="M10 18a8 8 0 1 0 0-16 8 8 0 0 0 0 16Zm.75-11.5a.75.75 0 0 0-1.5 0V7a.75.75 0 0 0 1.5 0v-.5ZM9.25 9.5a.75.75 0 0 1 1.5 0V14a.75.75 0 0 1-1.5 0V9.5Z"
        clipRule="evenodd"
      />
    </svg>
  );
}

/**
 * `role="alert"` on an error makes a screen reader announce it as soon as it
 * appears, which matters for a failed sign-in: the operator may still have
 * focus in the password field and would never see the text otherwise.
 */
export function Alert({ tone = 'info', title, children, className = '', onDismiss }) {
  const styles = ALERT_TONES[tone] || ALERT_TONES.info;

  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={`flex items-start gap-3 rounded-lg p-3.5 text-sm ring-1 ring-inset ${styles.wrapper} ${className}`}
    >
      <span className={`mt-0.5 shrink-0 ${styles.icon}`}>
        <AlertIcon tone={tone} />
      </span>

      <div className="min-w-0 flex-1">
        {title ? <p className="font-semibold">{title}</p> : null}
        {children ? <div className={title ? 'mt-0.5' : ''}>{children}</div> : null}
      </div>

      {onDismiss ? (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss"
          className="shrink-0 rounded p-0.5 opacity-60 transition hover:opacity-100"
        >
          <svg viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4" aria-hidden="true">
            <path d="M6.3 5.2 5.2 6.3 8.9 10l-3.7 3.7 1.1 1.1L10 11.1l3.7 3.7 1.1-1.1L11.1 10l3.7-3.7-1.1-1.1L10 8.9 6.3 5.2Z" />
          </svg>
        </button>
      ) : null}
    </div>
  );
}

const BADGE_TONES = {
  green: 'bg-green-50 text-green-700 ring-green-200',
  red: 'bg-red-50 text-red-700 ring-red-200',
  amber: 'bg-amber-50 text-amber-800 ring-amber-200',
  blue: 'bg-sky-50 text-sky-700 ring-sky-200',
  brand: 'bg-brand-50 text-brand-700 ring-brand-200',
  slate: 'bg-slate-100 text-slate-600 ring-slate-200',
};

export function Badge({ tone = 'slate', children, className = '' }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${
        BADGE_TONES[tone] || BADGE_TONES.slate
      } ${className}`}
    >
      {children}
    </span>
  );
}

/** Shown when a query succeeded but matched nothing. */
export function EmptyState({ title, description, action, icon = null, className = '' }) {
  return (
    <div className={`flex flex-col items-center justify-center px-6 py-14 text-center ${className}`}>
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-400">
        {icon || (
          <svg viewBox="0 0 24 24" fill="none" className="h-6 w-6" aria-hidden="true">
            <path
              d="M4 7h16M4 12h16M4 17h10"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
          </svg>
        )}
      </div>

      <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
      {description ? <p className="mt-1 max-w-sm text-sm text-slate-500">{description}</p> : null}
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

/**
 * Shown when a request failed. Always offers a retry: a transient network blip
 * is the most common cause, and reloading the whole SPA to recover from one is
 * a poor trade.
 */
export function ErrorState({ title = 'Could not load this', message, onRetry, className = '' }) {
  return (
    <div className={`flex flex-col items-center justify-center px-6 py-14 text-center ${className}`}>
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-red-500">
        <svg viewBox="0 0 24 24" fill="none" className="h-6 w-6" aria-hidden="true">
          <path
            d="M12 8.5v5m0 3h.01M10.3 3.9 2.6 17.2A1.8 1.8 0 0 0 4.2 20h15.6a1.8 1.8 0 0 0 1.6-2.8L13.7 3.9a1.8 1.8 0 0 0-3.4 0Z"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </svg>
      </div>

      <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
      {message ? <p className="mt-1 max-w-md text-sm text-slate-500">{message}</p> : null}

      {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className="mt-5 inline-flex items-center gap-1.5 rounded-lg bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 ring-1 ring-inset ring-slate-300 transition hover:bg-slate-50"
        >
          <svg viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4" aria-hidden="true">
            <path
              fillRule="evenodd"
              d="M15.3 4.7a7 7 0 1 0 1.6 7.3.75.75 0 1 0-1.4-.5 5.5 5.5 0 1 1-1.3-5.7l-1.9-.2a.75.75 0 1 0-.1 1.5l3.6.3a.75.75 0 0 0 .8-.7l.3-3.6a.75.75 0 0 0-1.5-.1l-.1 1.7Z"
              clipRule="evenodd"
            />
          </svg>
          Try again
        </button>
      ) : null}
    </div>
  );
}
