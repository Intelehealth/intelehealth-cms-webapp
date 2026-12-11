import { API_BASE_URL, API_TIMEOUT_MS, CONSENTS_TIMEOUT_MS } from '../config';
import type { Lookups, LovItem } from '../lovs';
import {
  ApiError,
  type CreateRequestPayload,
  type CreateRequestResponse,
  type GetConsentsRequest,
  type GetConsentsResponse,
  type OtpSession,
  type OtpState,
  type SendOtpRequest,
  type VerifyOtpResponse,
} from './types';

async function request<T>(method: string, path: string, body?: unknown, timeoutMs = API_TIMEOUT_MS): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'same-origin',
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    const timedOut = err instanceof DOMException && err.name === 'TimeoutError';
    throw new ApiError(0, { error_code: timedOut ? 'TIMEOUT' : 'NETWORK' });
  }

  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, data ?? { error_code: 'UPSTREAM_UNAVAILABLE' });
  return data as T;
}

export const dprApi = {
  getLookups: () => request<Lookups>('GET', '/lookups'),
  getApps: () => request<LovItem[]>('GET', '/apps'),
  sendOtp: (body: SendOtpRequest) => request<OtpState>('POST', '/otp/send', body),
  resendOtp: () => request<OtpState>('POST', '/otp/resend', {}),
  verifyOtp: (otp: string) => request<VerifyOtpResponse>('POST', '/otp/verify', { otp }),
  getOtpSession: () => request<OtpSession>('GET', '/otp/session'),
  clearOtpSession: () => request<void>('DELETE', '/otp/session'),
  createRequest: (body: CreateRequestPayload) => request<CreateRequestResponse>('POST', '/requests', body),
  getConsents: (body: GetConsentsRequest) =>
    request<GetConsentsResponse>('POST', '/consents', body, CONSENTS_TIMEOUT_MS),
};
