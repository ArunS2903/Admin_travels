import { checkPassword, ruleStatus } from '../lib/passwordPolicy';

/**
 * The rule checklist and strength meter under a password field.
 *
 * Two kinds of rule are shown, and the distinction is explicit rather than
 * implied: the first group must be met or the server refuses the password, the
 * second only makes it stronger. Showing them in one undifferentiated list
 * would either nag about optional rules or hide a blocking one.
 */

function CheckIcon({ met }) {
  return met ? (
    <svg viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4 text-green-600" aria-hidden="true">
      <path
        fillRule="evenodd"
        d="M16.7 5.8a1 1 0 0 1 .1 1.4l-7 8a1 1 0 0 1-1.5 0l-3.5-3.5a1 1 0 0 1 1.4-1.4l2.8 2.7 6.3-7.2a1 1 0 0 1 1.4-.1Z"
        clipRule="evenodd"
      />
    </svg>
  ) : (
    <svg viewBox="0 0 20 20" fill="none" className="h-4 w-4 text-slate-300" aria-hidden="true">
      <circle cx="10" cy="10" r="7" stroke="currentColor" strokeWidth="1.8" />
    </svg>
  );
}

const METER_COLOURS = [
  'bg-slate-200',
  'bg-red-500',
  'bg-amber-500',
  'bg-sky-500',
  'bg-green-600',
];

function StrengthMeter({ score, label }) {
  return (
    <div className="mb-3">
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-slate-500">Password strength</span>
        <span className="text-xs font-semibold text-slate-700">{label}</span>
      </div>

      <div
        className="flex gap-1"
        role="meter"
        aria-valuenow={score}
        aria-valuemin={0}
        aria-valuemax={4}
        aria-label={`Password strength: ${label}`}
      >
        {[1, 2, 3, 4].map((step) => (
          <div
            key={step}
            className={`h-1.5 flex-1 rounded-full transition-colors ${
              score >= step ? METER_COLOURS[score] : 'bg-slate-200'
            }`}
          />
        ))}
      </div>
    </div>
  );
}

export function PasswordChecklist({ password, showMeter = true, className = '' }) {
  const status = ruleStatus(password);
  const { score, label } = checkPassword(password);
  const touched = Boolean(password);

  return (
    <div className={`rounded-lg bg-slate-50 p-3.5 ring-1 ring-inset ring-slate-200 ${className}`}>
      {showMeter ? <StrengthMeter score={touched ? score : 0} label={touched ? label : '--'} /> : null}

      <ul className="space-y-1.5">
        {status.required.map((rule) => (
          <li key={rule.id} className="flex items-center gap-2 text-xs">
            <CheckIcon met={rule.met} />
            <span className={rule.met ? 'text-slate-600' : 'font-medium text-slate-700'}>
              {rule.label}
            </span>
          </li>
        ))}
      </ul>

      <p className="mt-3 mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
        Recommended
      </p>

      <ul className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
        {status.strength.map((rule) => (
          <li key={rule.id} className="flex items-center gap-2 text-xs">
            <CheckIcon met={rule.met} />
            <span className="text-slate-500">{rule.label}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
