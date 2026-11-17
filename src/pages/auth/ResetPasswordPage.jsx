import { useMemo, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { AuthLayout } from '../../components/layout/AuthLayout';
import { Button } from '../../components/ui/Button';
import { PasswordField } from '../../components/ui/Field';
import { Alert } from '../../components/ui/Feedback';
import { PasswordChecklist } from '../../components/PasswordChecklist';
import { api, toApiError } from '../../lib/api';
import { checkPassword } from '../../lib/passwordPolicy';

/**
 * Sets a new password, authorised by the one-use `verificationToken` the OTP
 * page obtained. Both the token and the address arrive in router state, so this
 * page cannot be reached without having proved ownership of the inbox.
 *
 * On success the backend deliberately does NOT return a session: the operator
 * signs in with the new password, which confirms they can actually use it. It
 * also ends every other live session for that account.
 */
export function ResetPasswordPage() {
  const navigate = useNavigate();
  const location = useLocation();

  const email = location.state?.email || '';
  const verificationToken = location.state?.verificationToken || '';

  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [fieldError, setFieldError] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  const passwordState = useMemo(() => checkPassword(password), [password]);

  async function handleSubmit(event) {
    event.preventDefault();
    setError(null);

    if (!passwordState.valid) {
      setFieldError(
        passwordState.failed.includes('length')
          ? 'Password must be at least 8 characters.'
          : 'Add at least one special character, for example ! @ # $ % & *.'
      );
      return;
    }
    setFieldError(null);

    setSubmitting(true);
    try {
      await api.post('/admin/auth/reset-password', { email, verificationToken, password });
      setDone(true);
    } catch (caught) {
      const apiError = toApiError(caught);
      setError(apiError);
      if (apiError.fields?.password) setFieldError(apiError.fields.password);
    } finally {
      setSubmitting(false);
    }
  }

  // Arriving here without a verified token means the flow was skipped.
  if (!email || !verificationToken) {
    return <Navigate to="/forgot-password" replace />;
  }

  if (done) {
    return (
      <AuthLayout title="Password changed" subtitle="Sign in with your new password to continue.">
        <Alert tone="success" title="All set">
          Your password has been changed and every other session for this account has been signed
          out.
        </Alert>

        <Button
          className="mt-6"
          fullWidth
          size="lg"
          onClick={() => navigate('/login', { replace: true })}
        >
          Go to sign in
        </Button>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title="Choose a new password"
      subtitle={
        <>
          For <strong className="text-slate-900">{email}</strong>.
        </>
      }
      footer={
        <Link to="/login" className="font-semibold text-brand-700 underline-offset-2 hover:underline">
          Back to sign in
        </Link>
      }
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-5">
        {error ? <ResetError error={error} /> : null}

        <div>
          <PasswordField
            label="New password"
            name="password"
            autoComplete="new-password"
            placeholder="Choose a new password"
            value={password}
            onChange={(event) => {
              setPassword(event.target.value);
              setFieldError(null);
            }}
            error={fieldError}
            hint="Visible - use the eye to hide it"
            disabled={submitting}
            autoFocus
          />
          <PasswordChecklist password={password} className="mt-3" />
        </div>

        <Button type="submit" fullWidth size="lg" loading={submitting} loadingLabel="Saving">
          Change password
        </Button>
      </form>
    </AuthLayout>
  );
}

function ResetError({ error }) {
  const expiredCodes = [
    'VERIFICATION_TOKEN_EXPIRED',
    'VERIFICATION_TOKEN_INVALID',
    'VERIFICATION_TOKEN_MISSING',
  ];

  if (expiredCodes.includes(error.code)) {
    return (
      <Alert tone="warning" title="That verification is no longer valid">
        <p>
          Reset codes are short-lived.{' '}
          <Link to="/forgot-password" className="font-semibold underline underline-offset-2">
            Start again
          </Link>
          .
        </p>
      </Alert>
    );
  }

  return <Alert tone="error">{error.message}</Alert>;
}
