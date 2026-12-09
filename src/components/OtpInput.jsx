import { useEffect, useMemo, useRef } from 'react';

/**
 * The six-box OTP entry.
 *
 * The behaviours that make this usable rather than infuriating:
 *   - typing a digit advances focus; Backspace in an empty box goes back
 *   - pasting the whole code (or an SMS autofill) fills every box, not just
 *     the first - the paste handler spreads the digits itself
 *   - arrow keys move between boxes
 *   - every box is `inputMode="numeric"`, so a phone shows the number pad
 *   - focus jumps to the first empty box on mount, and the parent can submit
 *     automatically once the last digit lands via `onComplete`
 *
 * The value is owned by the parent as one string, so there is no per-box state
 * to get out of sync with it.
 */
export function OtpInput({
  value = '',
  onChange,
  onComplete,
  length = 6,
  disabled = false,
  error = false,
  autoFocus = true,
}) {
  const inputs = useRef([]);

  const digits = useMemo(() => {
    const chars = String(value || '')
      .replace(/\D/g, '')
      .slice(0, length)
      .split('');
    return Array.from({ length }, (_, index) => chars[index] || '');
  }, [value, length]);

  useEffect(() => {
    if (!autoFocus || disabled) return;
    const firstEmpty = digits.findIndex((digit) => !digit);
    const target = firstEmpty === -1 ? length - 1 : firstEmpty;
    inputs.current[target]?.focus();
    // Only on mount: refocusing on every keystroke would fight the user.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Writes a new code upward and fires onComplete when it is full. */
  function commit(next) {
    const code = next.join('').slice(0, length);
    onChange?.(code);
    if (code.length === length && !code.includes('')) {
      onComplete?.(code);
    }
  }

  function handleChange(index, raw) {
    const typed = raw.replace(/\D/g, '');
    if (!typed) return;

    const next = [...digits];

    if (typed.length > 1) {
      // A paste or an autofill landed in one box: spread it from here on.
      for (let offset = 0; offset < typed.length && index + offset < length; offset += 1) {
        next[index + offset] = typed[index + offset - index];
      }
      commit(next);
      const landed = Math.min(index + typed.length, length - 1);
      inputs.current[landed]?.focus();
      return;
    }

    next[index] = typed;
    commit(next);
    if (index < length - 1) inputs.current[index + 1]?.focus();
  }

  function handleKeyDown(index, event) {
    if (event.key === 'Backspace') {
      event.preventDefault();
      const next = [...digits];

      if (next[index]) {
        // Clear this box but stay put, so a correction is one keystroke.
        next[index] = '';
        commit(next);
      } else if (index > 0) {
        next[index - 1] = '';
        commit(next);
        inputs.current[index - 1]?.focus();
      }
      return;
    }

    if (event.key === 'ArrowLeft' && index > 0) {
      event.preventDefault();
      inputs.current[index - 1]?.focus();
    }

    if (event.key === 'ArrowRight' && index < length - 1) {
      event.preventDefault();
      inputs.current[index + 1]?.focus();
    }
  }

  function handlePaste(event) {
    const pasted = (event.clipboardData?.getData('text') || '').replace(/\D/g, '');
    if (!pasted) return;

    event.preventDefault();
    const next = Array.from({ length }, (_, index) => pasted[index] || '');
    commit(next);
    inputs.current[Math.min(pasted.length, length - 1)]?.focus();
  }

  return (
    <div
      className="flex justify-between gap-2 sm:gap-3"
      role="group"
      aria-label={`Enter the ${length}-digit code`}
    >
      {digits.map((digit, index) => (
        <input
          key={index}
          ref={(node) => {
            inputs.current[index] = node;
          }}
          type="text"
          inputMode="numeric"
          autoComplete={index === 0 ? 'one-time-code' : 'off'}
          maxLength={length}
          value={digit}
          disabled={disabled}
          aria-label={`Digit ${index + 1}`}
          aria-invalid={error || undefined}
          onChange={(event) => handleChange(index, event.target.value)}
          onKeyDown={(event) => handleKeyDown(index, event)}
          onPaste={handlePaste}
          // Selecting on focus means typing over a filled box replaces it.
          onFocus={(event) => event.target.select()}
          className={[
            'h-12 w-full min-w-0 rounded-lg border-0 bg-white text-center text-xl font-semibold',
            'text-slate-900 shadow-sm ring-1 ring-inset',
            'focus:ring-2 focus:ring-inset focus:ring-brand-600',
            'disabled:bg-slate-50 disabled:text-slate-400',
            error ? 'ring-red-400' : 'ring-brand-200',
            'sm:h-14 sm:text-2xl',
          ].join(' ')}
        />
      ))}
    </div>
  );
}
