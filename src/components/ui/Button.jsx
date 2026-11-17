import { Spinner } from './Spinner';

/**
 * The one button in the app.
 *
 * While `loading` is true the button is disabled and its label is replaced by a
 * spinner plus `loadingLabel`, which is what stops a double submit on a slow
 * network - the usual cause of two accounts or two bookings from one click.
 */

const VARIANTS = {
  primary:
    'bg-brand-600 text-white hover:bg-brand-700 focus-visible:outline-brand-600 disabled:bg-brand-300',
  secondary:
    'bg-white text-slate-700 ring-1 ring-inset ring-slate-300 hover:bg-slate-50 focus-visible:outline-slate-400 disabled:text-slate-400',
  danger:
    'bg-red-600 text-white hover:bg-red-700 focus-visible:outline-red-600 disabled:bg-red-300',
  ghost:
    'bg-transparent text-slate-600 hover:bg-slate-100 focus-visible:outline-slate-400 disabled:text-slate-400',
};

const SIZES = {
  sm: 'px-3 py-1.5 text-sm gap-1.5',
  md: 'px-4 py-2.5 text-sm gap-2',
  lg: 'px-5 py-3 text-base gap-2',
};

export function Button({
  children,
  variant = 'primary',
  size = 'md',
  loading = false,
  loadingLabel = 'Working',
  fullWidth = false,
  type = 'button',
  className = '',
  disabled,
  ...rest
}) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      // Tells assistive tech the control is busy, not merely greyed out.
      aria-busy={loading || undefined}
      className={[
        'inline-flex items-center justify-center rounded-lg font-semibold transition',
        'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2',
        'disabled:cursor-not-allowed',
        VARIANTS[variant] || VARIANTS.primary,
        SIZES[size] || SIZES.md,
        fullWidth ? 'w-full' : '',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      {...rest}
    >
      {loading ? (
        <>
          <Spinner className="h-4 w-4" label={loadingLabel} />
          <span>{loadingLabel}...</span>
        </>
      ) : (
        children
      )}
    </button>
  );
}
