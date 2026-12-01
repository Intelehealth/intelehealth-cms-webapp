import type { LaunchSource } from '../config';

export interface ApiErrorBody {
  error_code: string | null;
  detail: string | null;
  attempts_left?: number | null;
  retry_after_sec?: number | null;
}

export class ApiError extends Error {
  code: string;
  status: number;
  attemptsLeft: number | null;
  retryAfterSec: number | null;

  constructor(status: number, body: Partial<ApiErrorBody> = {}) {
    super(body.detail ?? '');
    this.name = 'ApiError';
    this.status = status;
    this.code = body.error_code ?? 'UNKNOWN';
    this.attemptsLeft = body.attempts_left ?? null;
    this.retryAfterSec = body.retry_after_sec ?? null;
  }
}

export interface SendOtpRequest {
  full_name: string;
  email: string;
}

export interface OtpState {
  masked_email: string;
  expires_in_sec: number;
  resend_after_sec: number;
  resends_left: number;
}

export interface VerifyOtpResponse {
  full_name: string;
  email: string;
}

export type OtpSession =
  | { state: 'NONE' }
  | { state: 'VERIFIED'; full_name: string; email: string }
  | ({
      state: 'OTP';
      full_name: string;
      status: 'ACTIVE' | 'VERIFIED' | 'EXPIRED' | 'LOCKED';
      attempts_left: number;
      locked_until: string | null;
    } & OtpState);

export interface CreateRequestPayload {
  idempotency_key: string;
  full_name: string;
  identifier: string;
  requester_type_code: string;
  right_code: string;
  request_details: string;
  relation_code: string;
  source: LaunchSource;
}

export interface CreateRequestResponse {
  request_id: number;
  request_ref: string;
}

export type ConsentStatus = 'ACTIVE' | 'WITHDRAWN' | 'EXPIRED' | 'NOT_GIVEN';

export interface Consent {
  consent_id: string;
  purpose_code: string;
  purpose_name: string;
  purpose_description: string | null;
  data_categories: string[] | string | null;
  consented_at: string | null;
  channel: string | null;
  notice_version: string | null;
  status: ConsentStatus;
  withdrawn_at: string | null;
}

export interface GetConsentsRequest {
  source: LaunchSource;
  identifier: string;
  requester_type_code: string;
  relation_code: string;
}

export type GetConsentsResponse = { linked: false } | { linked: true; consents: Consent[] };
