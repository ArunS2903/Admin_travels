import { APP_NAME } from '../../lib/constants';

/**
 * The frame around the login, sign-up, OTP and password pages.
 *
 * Two columns on a wide screen and one on a narrow one. The marketing panel is
 * `hidden lg:flex` rather than merely squashed, so a phone gets the form at
 * full width with nothing competing for the viewport.
 */
export function AuthLayout({ title, subtitle, children, footer, badge }) {
  return (
    <div className="flex min-h-screen bg-slate-50">
      {/* Form column */}
      <div className="flex w-full flex-col justify-center px-5 py-10 sm:px-8 lg:w-[52%] lg:px-16">
        <div className="mx-auto w-full max-w-md">
          <div className="mb-8 flex items-center gap-2.5">
            <Logo />
            <span className="text-lg font-semibold tracking-tight text-slate-900">{APP_NAME}</span>
          </div>

          {badge ? <div className="mb-4">{badge}</div> : null}

          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">{title}</h1>
          {subtitle ? <p className="mt-2 text-sm leading-6 text-slate-600">{subtitle}</p> : null}

          <div className="mt-8 animate-fade-in">{children}</div>

          {footer ? <div className="mt-8 text-sm text-slate-600">{footer}</div> : null}
        </div>
      </div>

      {/* Decorative column. aria-hidden: it repeats nothing the form does not say. */}
      <div
        aria-hidden="true"
        className="relative hidden flex-1 flex-col justify-between overflow-hidden bg-brand-gradient p-14 lg:flex"
      >
        {/*
          The brand gradient runs through a bright orange, against which plain
          white text measures only 2.9:1. This slight darkening lifts it past
          5:1 across every stop while the logo's colours stay recognisable.
        */}
        <div className="pointer-events-none absolute inset-0 bg-slate-900/25" />

        <div
          className="pointer-events-none absolute inset-0 opacity-20"
          style={{
            backgroundImage:
              'radial-gradient(circle at 20% 20%, white 1px, transparent 1px), radial-gradient(circle at 70% 60%, white 1px, transparent 1px)',
            backgroundSize: '48px 48px, 64px 64px',
          }}
        />

        <div className="relative">
          <p className="text-sm font-semibold uppercase tracking-widest text-white">
            Operations console
          </p>
          <h2 className="mt-4 max-w-md text-3xl font-bold leading-tight text-white">
            Fleet, bookings and customers, in one place.
          </h2>
          <p className="mt-4 max-w-md text-sm leading-6 text-white/90">
            Everything you change here is live for the mobile app immediately -
            the panel and the app read the same database.
          </p>
        </div>

        <ul className="relative space-y-3 text-sm text-white/90">
          {[
            'Vehicles, photos and pricing',
            'Booking queue and fare breakdowns',
            'Customer activity and usage trends',
          ].map((item) => (
            <li key={item} className="flex items-center gap-2.5">
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-white/25">
                <svg viewBox="0 0 20 20" fill="currentColor" className="h-3 w-3 text-white">
                  <path
                    fillRule="evenodd"
                    d="M16.7 5.8a1 1 0 0 1 .1 1.4l-7 8a1 1 0 0 1-1.5 0l-3.5-3.5a1 1 0 0 1 1.4-1.4l2.8 2.7 6.3-7.2a1 1 0 0 1 1.4-.1Z"
                    clipRule="evenodd"
                  />
                </svg>
              </span>
              {item}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/**
 * The PP Travels & Cab mark, from public/logo.png.
 *
 * `alt=""` and `aria-hidden` because every place this appears already has the
 * business name in text beside it - announcing the logo too would just read
 * the name twice.
 *
 * The artwork has a white background rather than transparency, so it sits on a
 * white rounded tile; that keeps it from showing a pale square against the
 * page.
 */
export function Logo({ className = 'h-9 w-9' }) {
  return (
    <img
      src="/logo-mark.png"
      alt=""
      aria-hidden="true"
      className={`shrink-0 object-contain ${className}`}
    />
  );
}
