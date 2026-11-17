import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AuthLayout } from '../../components/layout/AuthLayout';
import { Button } from '../../components/ui/Button';
import { PasswordField, TextField } from '../../components/ui/Field';
import { Alert } from '../../components/ui/Feedback';
import { useAuth } from '../../auth/AuthContext';
import { api, toApiError, unwrap } from '../../lib/api';

/**
 * The first page the panel opens on.
 *
 * One field takes either a username or an email; the backend looks up both
 * (controllers/admin/auth.controller.js), so the operator does not have to
 * remember which they registered with.
 *
 * Error handling is split by the server's `code`, because the three cases need
 * different offers:
 *   - ADMIN_EMAIL_UNVERIFIED -> a link back into the OTP screen
 *   - ADMIN_PENDING          -> nothing to do but wait for approval
 *   - everything else        -> the generic message, shown as-is
 *
 * The generic message is deliberately the same for a wrong password and an
 * unknown account, so this page cannot be used to discover who has an account.
 *
 * The "Create one" link
 * ---------------------
 * It is not shown by default. An admin account can only be created by an
 * address a super admin has approved, so a link offered to everyone sends the
 * uninvited through a four-field form and an email verification before telling
 * them no.
 *
 * Instead the identifier field is checked as it is typed: once it looks like
 * an email address, the page asks the server whether *that* address may
 * register, and the link appears only if it may. The check is debounced and
 * only fires for something email-shaped, so typing a username costs nothing.
 */
export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [form, setForm] = useState({ identifier: '', password: '' });
  const [error, setError] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  // Where the operator was heading before the guard bounced them here.
  const returnTo = location.state?.from || '/';

  const [signupEligibility, setSignupEligibility] = useState(null);

  const identifier = form.identifier.trim().toLowerCase();
  // Loose on purpose. This only decides whether to spend a request; the server
  // does the real validation, and a stricter pattern here would mean an
  // approved address with an unusual TLD never got checked.
  const looksLikeEmail = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(identifier);

  useEffect(() => {
    if (!looksLikeEmail) {
      setSignupEligibility(null);
      return undefined;
    }

    // Debounced, and cancelled on the next keystroke: without this, every
    // character of a typed address is a request, and the answers can arrive
    // out of order and leave the link reflecting a half-typed address.
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const data = unwrap(
          await api.post('/admin/auth/signup-eligibility', { email: identifier })
        );
        if (!cancelled) setSignupEligibility(data);
      } catch (probeError) {
        // A rate limit or a network blip. Falling back to "no link" is the
        // safe direction: the operator can still reach /signup directly if
        // they were told to, and the server refuses an uninvited address
        // there anyway.
        if (!cancelled) setSignupEligibility(null);
        void toApiError(probeError);
      }
    }, 450);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [identifier, looksLikeEmail]);

  const canCreateAccount = signupEligibility?.canSignUp === true;

  function update(field, value) {
    setForm((current) => ({ ...current, [field]: value }));
    // Clear the field's error as soon as it is edited, not on submit: leaving
    // stale red text under a field the operator has already fixed is noise.
    setFieldErrors((current) => (current[field] ? { ...current, [field]: null } : current));
  }

  function validate() {
    const errors = {};
    if (!form.identifier.trim()) errors.identifier = 'Enter your username or email address.';
    if (!form.password) errors.password = 'Enter your password.';
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError(null);

    if (!validate()) return;

    setSubmitting(true);
    try {
      await login({
        identifier: form.identifier.trim().toLowerCase(),
        password: form.password,
      });
      navigate(returnTo, { replace: true });
    } catch (apiError) {
      setError(apiError);
      if (apiError.fields) setFieldErrors(apiError.fields);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthLayout
      title="Sign in"
      subtitle="Use the username or email address your admin account was created with."
      footer={
        canCreateAccount ? (
          <p>
            <span className="font-medium text-slate-700">{identifier}</span> has been
            approved for an admin account.{' '}
            <Link
              to="/signup"
              state={{ email: identifier }}
              className="font-semibold text-brand-700 underline-offset-2 hover:underline"
            >
              Create one
            </Link>
          </p>
        ) : (
          <p className="text-slate-500">
            Admin accounts are created by invitation. Ask an administrator to approve
            your email address, then enter it above.
          </p>
        )
      }
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-5">
        {error ? <LoginError error={error} identifier={form.identifier} /> : null}

        <TextField
          label="Username or email"
          name="identifier"
          type="text"
          autoComplete="username"
          autoCapitalize="off"
          spellCheck="false"
          placeholder="you@example.com"
          value={form.identifier}
          onChange={(event) => update('identifier', event.target.value)}
          error={fieldErrors.identifier}
          disabled={submitting}
          autoFocus
        />

        <div>
          <PasswordField
            label="Password"
            name="password"
            autoComplete="current-password"
            placeholder="Your password"
            value={form.password}
            onChange={(event) => update('password', event.target.value)}
            error={fieldErrors.password}
            disabled={submitting}
          />

          <div className="mt-2 flex justify-end">
            <Link
              to="/forgot-password"
              className="text-sm font-medium text-brand-700 underline-offset-2 hover:underline"
            >
              Forgot password?
            </Link>
          </div>
        </div>

        <Button type="submit" fullWidth size="lg" loading={submitting} loadingLabel="Signing in">
          Sign in
        </Button>
      </form>
    </AuthLayout>
  );
}

/** Turns the server's error code into something the operator can act on. */
function LoginError({ error, identifier }) {
  if (error.code === 'ADMIN_EMAIL_UNVERIFIED') {
    const email = error.details?.email || identifier;
    return (
      <Alert tone="warning" title="Your email address is not verified">
        <p>Finish verifying it to sign in.</p>
        <Link
          to="/verify-otp"
          state={{ email, purpose: 'signup_verify' }}
          className="mt-1.5 inline-block font-semibold underline underline-offset-2"
        >
          Enter the code we emailed you
        </Link>
      </Alert>
    );
  }

  if (error.code === 'ADMIN_PENDING') {
    return (
      <Alert tone="warning" title="Waiting for approval">
        Your account is verified but a super admin has not approved it yet. You will be able to sign
        in as soon as they do.
      </Alert>
    );
  }

  if (error.code === 'ADMIN_BLOCKED') {
    return (
      <Alert tone="error" title="Account blocked">
        {error.message}
      </Alert>
    );
  }

  if (error.code === 'ACCOUNT_LOCKED') {
    return (
      <Alert tone="error" title="Too many attempts">
        {error.message}
        {error.details?.lockUntil ? (
          <p className="mt-1 text-xs opacity-80">
            A super admin can unlock the account sooner by re-running the seed script.
          </p>
        ) : null}
      </Alert>
    );
  }

  return <Alert tone="error">{error.message}</Alert>;
}
