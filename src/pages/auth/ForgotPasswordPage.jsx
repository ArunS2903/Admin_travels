import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AuthLayout } from '../../components/layout/AuthLayout';
import { Button } from '../../components/ui/Button';
import { TextField } from '../../components/ui/Field';
import { Alert } from '../../components/ui/Feedback';
import { api, toApiError, unwrap } from '../../lib/api';

/**
 * Starts a password reset.
 *
 * The backend answers identically whether or not the address has an account, so
 * this page cannot be used to find out who is an admin. That means it must move
 * to the OTP screen on success even when no email was actually sent - telling
 * the operator "no such account" is exactly the leak the neutral response
 * exists to prevent.
 */
export function ForgotPasswordPage() {
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [error, setError] = useState(null);
  const [fieldError, setFieldError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError(null);

    const address = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(address)) {
      setFieldError('Enter a valid email address.');
      return;
    }
    setFieldError(null);

    setSubmitting(true);
    try {
      const response = await api.post('/admin/auth/forgot-password', { email: address });
      const data = unwrap(response) || {};

      navigate('/verify-otp', {
        state: {
          email: address,
          purpose: 'password_reset',
          otp: {
            expiresInSeconds: data.expiresInSeconds,
            resendInSeconds: data.resendInSeconds,
            otpLength: data.otpLength,
            devOtp: data.devOtp,
          },
        },
      });
    } catch (caught) {
      const apiError = toApiError(caught);
      setError(apiError);
      if (apiError.details?.retryAfterSeconds) {
        setError({
          ...apiError,
          message: `${apiError.message} You can ask for another code in ${apiError.details.retryAfterSeconds} seconds.`,
        });
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthLayout
      title="Reset your password"
      subtitle="Enter the email address on your admin account and we will send a code."
      footer={
        <Link to="/login" className="font-semibold text-brand-700 underline-offset-2 hover:underline">
          Back to sign in
        </Link>
      }
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-5">
        {error ? <Alert tone="error">{error.message}</Alert> : null}

        <TextField
          label="Email address"
          name="email"
          type="email"
          autoComplete="email"
          autoCapitalize="off"
          spellCheck="false"
          placeholder="you@example.com"
          value={email}
          onChange={(event) => {
            setEmail(event.target.value);
            setFieldError(null);
          }}
          error={fieldError}
          disabled={submitting}
          autoFocus
        />

        <Button type="submit" fullWidth size="lg" loading={submitting} loadingLabel="Sending code">
          Send reset code
        </Button>
      </form>
    </AuthLayout>
  );
}
