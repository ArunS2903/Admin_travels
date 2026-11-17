import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { AuthLayout } from '../../components/layout/AuthLayout';
import { Button } from '../../components/ui/Button';
import { Alert, Badge } from '../../components/ui/Feedback';
import { OtpInput } from '../../components/OtpInput';
import { api, toApiError, unwrap } from '../../lib/api';
import { formatCountdown } from '../../lib/format';
import { useAuth } from '../../auth/AuthContext';

/**
 * OTP verification, used by two flows:
 *
 *   purpose=signup_verify  -> completes sign-up. The first verified account is
 *                             handed a session and goes straight to the
 *                             dashboard; every later one lands on "waiting for
 *                             approval".
 *   purpose=password_reset -> exchanges the code for a one-use token and
 *                             forwards to the reset page.
 *
 * The page needs the address, which arrives in router state from the previous
 * step. Someone who opens /verify-otp directly has no address, so there is
 * nothing to verify - they are sent back rather than shown an unusable form.
 *
 * Two independent timers run here, matching the two server limits:
 *   - `expiresIn`  OTP_TTL_SECONDS, after which the code is dead
 *   - `resendIn`   OTP_RESEND_COOLDOWN_SECONDS, before which a resend is refused
 */
export function VerifyOtpPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { adoptSession } = useAuth();

  const state = location.state || {};
  const email = state.email || '';
  const purpose = state.purpose === 'password_reset' ? 'password_reset' : 'signup_verify';
  const isReset = purpose === 'password_reset';

  const [code, setCode] = useState('');
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [approvalRequired, setApprovalRequired] = useState(false);

  const initialOtp = state.otp || {};
  const [otpLength, setOtpLength] = useState(initialOtp.otpLength || 6);
  const [expiresIn, setExpiresIn] = useState(initialOtp.expiresInSeconds || 300);
  const [resendIn, setResendIn] = useState(initialOtp.resendInSeconds || 30);
  // Only ever set when EMAIL_PROVIDER=mock and NODE_ENV is not production.
  const [devOtp, setDevOtp] = useState(initialOtp.devOtp || null);

  // One interval drives both countdowns, so they cannot drift apart.
  useEffect(() => {
    const timer = setInterval(() => {
      setExpiresIn((value) => (value > 0 ? value - 1 : 0));
      setResendIn((value) => (value > 0 ? value - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  // Avoids a double submit when onComplete fires and the operator also clicks.
  const verifying = useRef(false);

  const verify = useCallback(
    async (submittedCode) => {
      if (verifying.current) return;
      const trimmed = String(submittedCode || '').trim();
      if (trimmed.length !== otpLength) {
        setError({ message: `Enter all ${otpLength} digits.` });
        return;
      }

      verifying.current = true;
      setSubmitting(true);
      setError(null);
      setNotice(null);

      try {
        if (isReset) {
          const response = await api.post('/admin/auth/verify-reset-otp', {
            email,
            otp: trimmed,
          });
          const data = unwrap(response);

          navigate('/reset-password', {
            replace: true,
            state: { email, verificationToken: data.verificationToken },
          });
          return;
        }

        const response = await api.post('/admin/auth/verify-otp', { email, otp: trimmed });
        const data = unwrap(response);

        if (data.approvalRequired) {
          // Verified, but an ordinary admin: nothing more to do here.
          setApprovalRequired(true);
          return;
        }

        // First account on the install: a session came back with the response.
        adoptSession(data);
        navigate('/', { replace: true });
      } catch (caught) {
        const apiError = toApiError(caught);
        setError(apiError);
        // A dead or blocked code cannot be fixed by retyping it.
        if (['OTP_EXPIRED', 'OTP_ATTEMPTS_EXCEEDED'].includes(apiError.code)) {
          setExpiresIn(0);
          setCode('');
        }
      } finally {
        verifying.current = false;
        setSubmitting(false);
      }
    },
    [adoptSession, email, isReset, navigate, otpLength]
  );

  async function handleResend() {
    setResending(true);
    setError(null);
    setNotice(null);

    try {
      const path = isReset ? '/admin/auth/forgot-password' : '/admin/auth/resend-otp';
      const response = await api.post(path, { email });
      const data = unwrap(response) || {};

      setCode('');
      setExpiresIn(data.expiresInSeconds || 300);
      setResendIn(data.resendInSeconds || 30);
      if (data.otpLength) setOtpLength(data.otpLength);
      setDevOtp(data.devOtp || null);
      setNotice('A new code is on its way. Check your inbox.');
    } catch (caught) {
      const apiError = toApiError(caught);
      setError(apiError);
      // Honour the server's own cooldown rather than guessing.
      if (apiError.details?.retryAfterSeconds) {
        setResendIn(apiError.details.retryAfterSeconds);
      }
    } finally {
      setResending(false);
    }
  }

  // No address: there is nothing this page can verify.
  if (!email) {
    return <Navigate to={isReset ? '/forgot-password' : '/signup'} replace />;
  }

  if (approvalRequired) {
    return (
      <AuthLayout
        title="Email verified"
        subtitle="Your address is confirmed. One more step before you can sign in."
        footer={
          <Link to="/login" className="font-semibold text-brand-700 underline-offset-2 hover:underline">
            Back to sign in
          </Link>
        }
      >
        <Alert tone="success" title="Waiting for approval">
          A super admin must approve your account before you can sign in. You will not be able to
          reach the panel until they do.
        </Alert>
      </AuthLayout>
    );
  }

  const expired = expiresIn <= 0;

  return (
    <AuthLayout
      title={isReset ? 'Enter your reset code' : 'Verify your email'}
      subtitle={
        <>
          We emailed a {otpLength}-digit code to <strong className="text-slate-900">{email}</strong>.
        </>
      }
      badge={
        state.willBeSuperAdmin && !isReset ? (
          <Badge tone="brand">You will be the super admin for this panel</Badge>
        ) : null
      }
      footer={
        <Link
          to={isReset ? '/login' : '/signup'}
          className="font-semibold text-brand-700 underline-offset-2 hover:underline"
        >
          {isReset ? 'Back to sign in' : 'Use a different address'}
        </Link>
      }
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          verify(code);
        }}
        noValidate
        className="space-y-5"
      >
        {devOtp ? (
          <Alert tone="info" title="Development mode">
            <p>
              EMAIL_PROVIDER is <code className="font-mono">mock</code>, so no email was sent. Your
              code is{' '}
              <strong className="font-mono text-base tracking-widest">{devOtp}</strong>.
            </p>
          </Alert>
        ) : null}

        {notice ? <Alert tone="success">{notice}</Alert> : null}
        {error ? <Alert tone="error">{error.message}</Alert> : null}

        <OtpInput
          value={code}
          onChange={setCode}
          onComplete={verify}
          length={otpLength}
          disabled={submitting || expired}
          error={Boolean(error)}
        />

        <div className="flex items-center justify-between gap-3 text-sm">
          {expired ? (
            <span className="font-medium text-red-600">This code has expired.</span>
          ) : (
            <span className="text-slate-500">
              Expires in{' '}
              <strong className="font-mono text-slate-700">{formatCountdown(expiresIn)}</strong>
            </span>
          )}

          <button
            type="button"
            onClick={handleResend}
            disabled={resending || resendIn > 0}
            className="font-semibold text-brand-700 transition disabled:cursor-not-allowed disabled:text-slate-400"
          >
            {resending
              ? 'Sending...'
              : resendIn > 0
                ? `Resend in ${formatCountdown(resendIn)}`
                : 'Resend code'}
          </button>
        </div>

        <Button
          type="submit"
          fullWidth
          size="lg"
          loading={submitting}
          loadingLabel="Verifying"
          disabled={expired || code.length !== otpLength}
        >
          {isReset ? 'Continue' : 'Verify email'}
        </Button>
      </form>
    </AuthLayout>
  );
}
