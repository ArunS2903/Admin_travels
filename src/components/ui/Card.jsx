/**
 * Surfaces and page furniture: the card every section sits in, the page header,
 * and the stat tile the dashboard repeats.
 */

export function Card({ children, className = '', padded = true }) {
  return (
    <section
      className={`rounded-2xl border border-brand-100 bg-white shadow-[0_8px_24px_rgba(20,85,184,0.08)] ${padded ? 'p-5 sm:p-6' : ''} ${className}`}
    >
      {children}
    </section>
  );
}

export function CardHeader({ title, description, action, className = '' }) {
  return (
    <div className={`flex flex-wrap items-start justify-between gap-3 ${className}`}>
      <div className="min-w-0">
        <h2 className="text-base font-semibold text-navy">{title}</h2>
        {description ? <p className="mt-0.5 text-sm text-slate-500">{description}</p> : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}

export function PageHeader({ title, description, action, className = '' }) {
  return (
    <div
      className={`mb-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-brand-100 bg-gradient-to-r from-[#EEF5FF] via-white to-[#DCEBFF] px-5 py-5 shadow-[0_6px_20px_rgba(20,85,184,0.07)] sm:px-6 ${className}`}
    >
      <div className="min-w-0 border-l-4 border-brand-600 pl-4">
        <h1 className="text-2xl font-bold tracking-tight text-navy">{title}</h1>
        {description ? <p className="mt-1 max-w-2xl text-sm leading-6 text-slate-600">{description}</p> : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}

const TILE_TONES = {
  brand: 'bg-brand-50 text-brand-600',
  green: 'bg-green-50 text-green-600',
  amber: 'bg-amber-50 text-amber-600',
  slate: 'bg-sky-100 text-sky-700',
};

/**
 * One headline number.
 *
 * `loading` renders a pulsing bar in place of the value rather than a zero:
 * showing "0" while the request is still in flight reads as a real figure and
 * is actively misleading on a revenue card.
 */
export function StatTile({ label, value, hint, icon, tone = 'brand', loading = false }) {
  return (
    <div className="rounded-2xl border border-brand-100 bg-white p-5 shadow-[0_8px_24px_rgba(20,85,184,0.08)]">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-medium text-slate-500">{label}</p>

          {loading ? (
            <div className="mt-2 h-8 w-24 animate-pulse rounded bg-slate-200" />
          ) : (
            <p className="mt-1.5 text-2xl font-bold tracking-tight text-navy">{value}</p>
          )}

          {hint && !loading ? <p className="mt-1 text-xs text-slate-500">{hint}</p> : null}
        </div>

        {icon ? (
          <span
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${
              TILE_TONES[tone] || TILE_TONES.brand
            }`}
            aria-hidden="true"
          >
            {icon}
          </span>
        ) : null}
      </div>
    </div>
  );
}
