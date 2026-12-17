import { useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AuthLayout } from '../../components/layout/AuthLayout';
import { Button } from '../../components/ui/Button';
import { PasswordField, TextField } from '../../components/ui/Field';
import { Alert } from '../../components/ui/Feedback';
import { PasswordChecklist } from '../../components/PasswordChecklist';
import { api, toApiError, unwrap } from '../../lib/api';
import { checkPassword } from '../../lib/passwordPolicy';

/**
 * Create an admin account.
 *
 * One password field, shown in clear text by default, and no "confirm
 * password": there is nothing to mistype unseen, and the checklist below the
 * field says exactly what the server will accept.
 *
 * The server decides whether the address is allowed at all
 * (ADMIN_ALLOWED_EMAILS). A rejection here is not a validation failure the
 * operator can fix by editing the form, so EMAIL_NOT_ALLOWED and SIGNUP_CLOSED
 * get their own explanations rather than a red line under the email box.
 */
/** Strips the spacing a pasted number carries; the server does the same. */
function normalizePhone(value) {
  return String(value || '').trim().replace(/[\s()-]/g, '');
}

export function SignupPage() {
  const navigate = useNavigate();
  const location = useLocation();

  const [form, setForm] = useState({
    name: '',
    username: '',
    // Carried from the sign-in page, which has already checked that this
    // address was approved - retyping it there would be the second time of
    // asking, and a typo on the second attempt means an unexplained refusal.
    email: location.state?.email || '',
    // Optional. Collected here so a new account arrives with a way to reach
    // the person, rather than leaving a super admin to chase it afterwards.
    phone: '',
    password: '',
  });
  const [error, setError] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  const passwordState = useMemo(() => checkPassword(form.password), [form.password]);

  function update(field, value) {
    setForm((current) => ({ ...current, [field]: value }));
    setFieldErrors((current) => (current[field] ? { ...current, [field]: null } : current));
  }

  /**
   * Mirrors the server's zod schema (backend/src/validators/admin.js) so the
   * obvious mistakes are caught without a round trip. The server validates
   * again regardless; this is courtesy, not a security boundary.
   */
  function validate() {
    const errors = {};

    const name = form.name.trim();
    if (name.length < 2) {
      errors.name = 'Enter your full name.';
    } else if (!/^[\p{L}\p{M}\s.'-]+$/u.test(name)) {
      errors.name = 'Name can only contain letters, spaces, apostrophes and hyphens.';
    }

    const username = form.username.trim().toLowerCase();
    if (username.length < 3) {
      errors.username = 'Username must be at least 3 characters.';
    } else if (!/^[a-z0-9._-]+$/.test(username)) {
      errors.username = 'Use only letters, numbers, dots, underscores and hyphens.';
    }

    const email = form.email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      errors.email = 'Enter a valid email address.';
    }

    /**
     * Only checked when something was typed: the field is optional, and an
     * error under an empty optional box reads as a required one.
     */
    const phone = normalizePhone(form.phone);
    if (phone && !/^\+[1-9]\d{7,14}$/.test(phone)) {
      errors.phone = 'Include the country code, for example +919876543210.';
    }

    if (!passwordState.valid) {
      errors.password = passwordState.failed.includes('length')
        ? 'Password must be at least 8 characters.'
        : 'Add at least one special character, for example ! @ # $ % & *.';
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError(null);

    if (!validate()) return;

    setSubmitting(true);
    try {
      const response = await api.post('/admin/auth/signup', {
        name: form.name.trim(),
        username: form.username.trim().toLowerCase(),
        email: form.email.trim().toLowerCase(),
        // Omitted rather than sent empty: the schema takes an absent key as
        // "no number", while "" would fail its format check.
        ...(normalizePhone(form.phone) ? { phone: normalizePhone(form.phone) } : {}),
        password: form.password,
      });

      const data = unwrap(response);

      // The OTP screen needs the address and, in development, the mock code.
      navigate('/verify-otp', {
        replace: true,
        state: {
          email: data.email,
          purpose: 'signup_verify',
          willBeSuperAdmin: data.willBeSuperAdmin,
          otp: data.otp,
        },
      });
    } catch (caught) {
      const apiError = toApiError(caught);
      setError(apiError);
      if (apiError.fields) setFieldErrors(apiError.fields);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthLayout
      title="Create an admin account"
      subtitle="We will email you a code to verify the address before the account can be used."
      footer={
        <p>
          Already have an account?{' '}
          <Link
            to="/login"
            className="font-semibold text-brand-700 underline-offset-2 hover:underline"
          >
            Sign in
          </Link>
        </p>
      }
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-5">
        {error ? <SignupError error={error} /> : null}

        <TextField
          label="Full name"
          name="name"
          autoComplete="name"
          placeholder="Priya Raman"
          value={form.name}
          onChange={(event) => update('name', event.target.value)}
          error={fieldErrors.name}
          disabled={submitting}
          autoFocus
        />

        <TextField
          label="Username"
          name="username"
          autoComplete="username"
          autoCapitalize="off"
          spellCheck="false"
          placeholder="priya.raman"
          value={form.username}
          onChange={(event) => update('username', event.target.value)}
          error={fieldErrors.username}
          description="You can sign in with either this or your email address."
          disabled={submitting}
        />

        <TextField
          label="Email address"
          name="email"
          type="email"
          autoComplete="email"
          autoCapitalize="off"
          spellCheck="false"
          placeholder="priya@example.com"
          value={form.email}
          onChange={(event) => update('email', event.target.value)}
          error={fieldErrors.email}
          disabled={submitting}
        />

        <TextField
          label="Mobile number"
          hint="Optional"
          name="phone"
          type="tel"
          autoComplete="tel"
          placeholder="+919876543210"
          value={form.phone}
          onChange={(event) => update('phone', event.target.value)}
          error={fieldErrors.phone}
          disabled={submitting}
          description="A contact number for colleagues. It is not used to sign in."
        />

        <div>
          <PasswordField
            label="Password"
            name="password"
            autoComplete="new-password"
            placeholder="Choose a password"
            value={form.password}
            onChange={(event) => update('password', event.target.value)}
            error={fieldErrors.password}
            hint="Visible - use the eye to hide it"
            disabled={submitting}
          />
          <PasswordChecklist password={form.password} className="mt-3" />
        </div>

        <Button type="submit" fullWidth size="lg" loading={submitting} loadingLabel="Creating account">
          Create account
        </Button>
      </form>
    </AuthLayout>
  );
}

function SignupError({ error }) {
  if (error.code === 'SIGNUP_CLOSED') {
    return (
      <Alert tone="warning" title="Sign-up is closed on this server">
        <p>{error.message}</p>
      </Alert>
    );
  }

  if (error.code === 'EMAIL_NOT_ALLOWED') {
    return (
      <Alert tone="warning" title="That address cannot create an account">
        <p>
          Only addresses an administrator has allow-listed may register. Ask a super admin to add
          yours.
        </p>
      </Alert>
    );
  }

  if (error.code === 'ADMIN_EXISTS') {
    return (
      <Alert tone="warning" title="Account already exists">
        <p>
          An admin account already uses that email address.{' '}
          <Link to="/login" className="font-semibold underline underline-offset-2">
            Sign in instead
          </Link>
          .
        </p>
      </Alert>
    );
  }

  if (error.code === 'USERNAME_TAKEN') {
    return <Alert tone="error">That username is already taken. Please pick another.</Alert>;
  }

  // A field-level validation failure is already shown under each input.
  if (error.code === 'VALIDATION_ERROR') {
    return <Alert tone="error">Please correct the highlighted fields.</Alert>;
  }

  return <Alert tone="error">{error.message}</Alert>;
}
