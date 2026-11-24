import { ApiError } from '../api/types';
import { t } from '../i18n';

const SESSION_CODES = new Set(['SESSION_INVALID', 'SESSION_EXPIRED', 'SESSION_ALREADY_USED']);

export const isSessionError = (err: unknown) => err instanceof ApiError && SESSION_CODES.has(err.code);

export function apiErrorMessage(err: unknown): string {
  if (!(err instanceof ApiError)) return t.msg.submitError(t.msg.somethingWrong);
  switch (err.code) {
    case 'VALIDATION_ERROR':
      return t.msg.validationError;
    case 'CAPTCHA_FAILED':
      return t.msg.captchaFailed;
    case 'OTP_INVALID':
      return t.msg.wrongOtp(err.attemptsLeft);
    case 'SESSION_INVALID':
    case 'SESSION_EXPIRED':
    case 'SESSION_ALREADY_USED':
      return t.msg.sessionExpired;
    case 'OTP_REQUEST_NOT_FOUND':
      return t.msg.sessionEnded;
    case 'OTP_ALREADY_USED':
      return t.msg.otpAlreadyUsed;
    case 'OTP_EXPIRED':
      return t.msg.expiredOtp;
    case 'LOCKED':
      return t.msg.tooManyAttempts;
    case 'RATE_LIMITED':
      return t.msg.rateLimited;
    case 'RESEND_TOO_SOON':
      return t.msg.resendTooSoon(err.retryAfterSec ?? 60);
    case 'MAX_RESENDS_REACHED':
      return t.msg.maxResends;
    case 'EMAIL_SEND_FAILED':
      return t.msg.emailSendFailed;
    case 'NETWORK':
    case 'TIMEOUT':
    case 'UPSTREAM_UNAVAILABLE':
    case 'CONFIG_ERROR':
      return t.msg.submitError(t.msg.serverUnreachable);
  }
  return t.msg.submitError(err.message || t.msg.somethingWrong);
}
