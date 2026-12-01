import { useEffect, useRef, useState, type FormEvent } from 'react';
import { dprApi } from '../api/dprApi';
import { ApiError, type OtpState } from '../api/types';
import { Alert } from '../components/Alert';
import { TextField } from '../components/FormField';
import { OTP_LENGTH } from '../config';
import { t } from '../i18n';
import { btn, card, cardTitle, control, label, requiredMark } from '../components/ui';
import { apiErrorMessage } from '../utils/errors';
import { isValidEmail } from '../utils/validation';

export interface VerifiedSession {
  fullName: string;
  email: string;
}

interface Props {
  onVerified: (session: VerifiedSession) => void;
  initialError?: string;
}

interface OtpTimers {
  maskedEmail: string;
  validMinutes: number;
  resendAt: number;
  resendsLeft: number;
}

const toTimers = (s: OtpState): OtpTimers => ({
  maskedEmail: s.masked_email,
  validMinutes: Math.ceil(s.expires_in_sec / 60),
  resendAt: Date.now() + s.resend_after_sec * 1000,
  resendsLeft: s.resends_left,
});

function useCountdown(until: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const timer = until > Date.now() ? setInterval(tick, 1000) : undefined;
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [until]);
  return Math.max(0, Math.ceil((until - now) / 1000));
}

const formatSeconds = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

export function LoginPage({ onVerified, initialError = '' }: Props) {
  const [restoring, setRestoring] = useState(true);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [nameTouched, setNameTouched] = useState(false);
  const [emailTouched, setEmailTouched] = useState(false);

  const [timers, setTimers] = useState<OtpTimers | null>(null);
  const [otp, setOtp] = useState('');
  const resendIn = useCountdown(timers?.resendAt ?? 0);

  const [sending, setSending] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState(initialError);
  const otpRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let cancelled = false;
    dprApi
      .getOtpSession()
      .then((session) => {
        if (cancelled) return;
        if (session.state === 'VERIFIED') {
          onVerified({ fullName: session.full_name, email: session.email });
        } else if (session.state === 'OTP') {
          setFullName(session.full_name);
          setTimers(toTimers(session));
          if (session.status === 'LOCKED') setError(t.msg.tooManyAttempts);
        }
      })
      .catch(() => {})
      .finally(() => !cancelled && setRestoring(false));
    return () => {
      cancelled = true;
    };
  }, [onVerified]);

  const trimmedEmail = email.trim();
  const emailValid = isValidEmail(trimmedEmail);
  const nameValid = fullName.trim().length > 0;
  const canSendOtp = emailValid && nameValid && !sending;
  const otpStep = timers !== null;

  async function handleSendOtp(e: FormEvent) {
    e.preventDefault();
    setNameTouched(true);
    setEmailTouched(true);
    if (!canSendOtp) return;
    setSending(true);
    setError('');
    try {
      const state = await dprApi.sendOtp({ full_name: fullName.trim(), email: trimmedEmail });
      setTimers(toTimers(state));
      setOtp('');
      setTimeout(() => otpRef.current?.focus(), 0);
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setSending(false);
    }
  }

  async function handleResend() {
    setSending(true);
    setError('');
    try {
      setTimers(toTimers(await dprApi.resendOtp()));
      setOtp('');
      otpRef.current?.focus();
    } catch (err) {
      setError(apiErrorMessage(err));
      if (err instanceof ApiError) {
        if (err.code === 'RESEND_TOO_SOON' && err.retryAfterSec) {
          setTimers((prev) => prev && { ...prev, resendAt: Date.now() + err.retryAfterSec! * 1000 });
        }
        if (err.code === 'MAX_RESENDS_REACHED') setTimers((prev) => prev && { ...prev, resendsLeft: 0 });
        if (err.code === 'OTP_REQUEST_NOT_FOUND') setTimers(null);
      }
    } finally {
      setSending(false);
    }
  }

  async function handleVerify(e: FormEvent) {
    e.preventDefault();
    if (otp.length !== OTP_LENGTH || verifying) return;
    setVerifying(true);
    setError('');
    try {
      const res = await dprApi.verifyOtp(otp);
      onVerified({ fullName: res.full_name || fullName.trim(), email: res.email });
    } catch (err) {
      setError(apiErrorMessage(err));
      if (err instanceof ApiError && err.code === 'OTP_REQUEST_NOT_FOUND') setTimers(null);
      setVerifying(false);
    }
  }

  function changeEmail() {
    void dprApi.clearOtpSession().catch(() => {});
    setTimers(null);
    setOtp('');
    setError('');
  }

  if (restoring) {
    return (
      <section className={card} aria-busy="true">
        <p className="text-muted">{t.loading}</p>
      </section>
    );
  }

  const resendsLeft = timers?.resendsLeft ?? 0;

  return (
    <section className={card} aria-labelledby="login-title">
      <h2 id="login-title" className={cardTitle}>
        {t.login.title}
      </h2>
      <p className="mb-5 text-muted">{t.login.intro}</p>

      <form onSubmit={handleSendOtp} noValidate>
        <TextField
          id="login-fullName"
          label={t.login.fullName}
          value={fullName}
          onChange={setFullName}
          onBlur={() => setNameTouched(true)}
          error={nameTouched && !nameValid ? t.msg.required : undefined}
          autoComplete="name"
          maxLength={100}
          required
          readOnly={otpStep}
        />
        {!otpStep && (
          <TextField
            id="login-email"
            label={t.login.email}
            type="email"
            inputMode="email"
            autoComplete="email"
            value={email}
            onChange={setEmail}
            onBlur={() => setEmailTouched(true)}
            error={
              emailTouched && !trimmedEmail
                ? t.msg.required
                : emailTouched && !emailValid
                  ? t.msg.invalidEmail
                  : undefined
            }
            maxLength={254}
            required
          />
        )}

        {!otpStep && (
          <button type="submit" className={`${btn.primary} mt-2 w-full`} disabled={!canSendOtp}>
            {sending ? t.login.sending : t.login.sendOtp}
          </button>
        )}
      </form>

      {timers && (
        <form onSubmit={handleVerify} noValidate className="mt-1">
          <Alert variant="info">{t.msg.otpSent(timers.maskedEmail, timers.validMinutes)}</Alert>
          <button type="button" className={btn.link} onClick={changeEmail}>
            {t.login.changeEmail}
          </button>

          <div className="mb-4">
            <label htmlFor="login-otp" className={label}>
              {t.login.otp}
              <span className={requiredMark} aria-hidden="true">
                {' '}*
              </span>
            </label>
            <input
              ref={otpRef}
              id="login-otp"
              className={`${control(!!error)} max-w-56 text-center text-2xl tracking-[0.4em]`}
              value={otp}
              onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, OTP_LENGTH))}
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={OTP_LENGTH}
              aria-required
              aria-invalid={!!error}
            />
          </div>

          {error && <Alert variant="error">{error}</Alert>}

          <div className="flex flex-wrap gap-3 *:flex-[1_1_140px]">
            <button type="submit" className={btn.primary} disabled={otp.length !== OTP_LENGTH || verifying}>
              {verifying ? t.login.verifying : t.login.submit}
            </button>
            <button
              type="button"
              className={btn.secondary}
              onClick={handleResend}
              disabled={resendIn > 0 || sending || resendsLeft <= 0}
            >
              {sending
                ? t.login.sending
                : resendIn > 0
                  ? t.login.resendIn(formatSeconds(resendIn))
                  : t.login.resendOtp}
            </button>
          </div>
          {resendsLeft <= 0 && <p className="mt-2 text-sm text-muted">{t.login.resendLimit}</p>}
        </form>
      )}

      {!otpStep && error && <Alert variant="error">{error}</Alert>}
    </section>
  );
}
