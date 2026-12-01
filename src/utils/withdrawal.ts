import type { Consent, ConsentStatus, CreateRequestPayload } from '../api/types';
import { REQUEST_DETAILS_MAX, type LaunchSource } from '../config';
import { t } from '../i18n';
import { PATIENT_CODE, WITHDRAWAL_RIGHT_CODE } from '../lovs';
import { NAME_RE, isValidEmail, needsRequesterInfo, parseMobile } from './validation';

const OPENMRS_ID_RE = /^[A-Za-z0-9][A-Za-z0-9-]*$/;

export interface WithdrawalValues {
  fullName: string;
  requesterType: string;
  requester: string;
  requesterDetails: string;
  requesterContact: string;
  dpIdentifier: string;
  withdrawalDetails: string;
}

export type WithdrawalKey = keyof WithdrawalValues;
export type WithdrawalErrors = Partial<Record<WithdrawalKey, string>>;

export const emptyWithdrawal = (fullName = '', requesterType = ''): WithdrawalValues => ({
  fullName,
  requesterType,
  requester: '',
  requesterDetails: '',
  requesterContact: '',
  dpIdentifier: '',
  withdrawalDetails: '',
});

export const isPatient = (requesterType: string) => requesterType === PATIENT_CODE;

export const WITHDRAWAL_MAX: Partial<Record<WithdrawalKey, number>> = {
  fullName: 100,
  requesterDetails: 500,
  requesterContact: 254,
  dpIdentifier: 254,
  withdrawalDetails: 1000,
};

const MIN: Partial<Record<WithdrawalKey, number>> = {
  fullName: 2,
  requesterDetails: 2,
  withdrawalDetails: 10,
};

export function identityFields(values: WithdrawalValues): WithdrawalKey[] {
  return [
    'fullName',
    'requesterType',
    'requester',
    ...(needsRequesterInfo(values.requester) ? (['requesterDetails', 'requesterContact'] as const) : []),
    'dpIdentifier',
  ];
}

function validateField(key: WithdrawalKey, values: WithdrawalValues): string | undefined {
  const value = values[key].trim();
  if (!value) return t.msg.required;

  const min = MIN[key];
  const max = key === 'dpIdentifier' && isPatient(values.requesterType) ? 50 : WITHDRAWAL_MAX[key];
  if (min && value.length < min) return t.msg.minLength(min);
  if (max && value.length > max) return t.msg.maxLength(max);

  switch (key) {
    case 'fullName':
      return NAME_RE.test(value) ? undefined : t.msg.invalidName;
    case 'requesterContact':
      return parseMobile(value) || isValidEmail(value) ? undefined : t.msg.invalidNomineeContact;
    case 'dpIdentifier':
      if (isPatient(values.requesterType)) return OPENMRS_ID_RE.test(value) ? undefined : t.msg.invalidOpenMrsId;
      return isValidEmail(value) ? undefined : t.msg.invalidEmail;
  }
  return undefined;
}

export function validateWithdrawal(values: WithdrawalValues, withDetails: boolean): WithdrawalErrors {
  const errors: WithdrawalErrors = {};
  const keys = [...identityFields(values), ...(withDetails ? (['withdrawalDetails'] as const) : [])];
  for (const key of keys) {
    const error = validateField(key, values);
    if (error) errors[key] = error;
  }
  return errors;
}

export interface ConsentChange {
  consent: Consent;
  to: ConsentStatus;
}

function isoWithOffset(date: Date): string {
  const pad = (n: number) => String(Math.abs(n)).padStart(2, '0');
  const offset = -date.getTimezoneOffset();
  const sign = offset >= 0 ? '+' : '-';
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}` +
    `${sign}${pad(Math.trunc(offset / 60))}:${pad(offset % 60)}`
  );
}

export function buildWithdrawalDetails(
  values: WithdrawalValues,
  changes: ConsentChange[] | null,
  withTimestamp = false,
): string {
  const requesterInfo = needsRequesterInfo(values.requester)
    ? {
        requester_details: values.requesterDetails.trim(),
        requester_contact: values.requesterContact.trim(),
      }
    : null;

  return JSON.stringify({
    requester_type: values.requesterType,
    identifier_type: isPatient(values.requesterType) ? 'OPENMRS_ID' : 'EMAIL',
    dp_identifier: values.dpIdentifier.trim(),
    ...(changes
      ? {
          consents: changes.map(({ consent, to }) => ({
            consent_id: consent.consent_id,
            purpose_code: consent.purpose_code,
            from: consent.status,
            to,
          })),
        }
      : { withdrawal_details: values.withdrawalDetails.trim() }),
    ...requesterInfo,
    ...(withTimestamp ? { confirmed_at: isoWithOffset(new Date()) } : {}),
  });
}

export const isWithdrawalTooLong = (values: WithdrawalValues, changes: ConsentChange[] | null) =>
  buildWithdrawalDetails(values, changes, true).length > REQUEST_DETAILS_MAX;

export function buildWithdrawalPayload(
  values: WithdrawalValues,
  requestDetails: string,
  source: LaunchSource,
  idempotencyKey: string,
): CreateRequestPayload {
  return {
    idempotency_key: idempotencyKey,
    full_name: values.fullName.trim(),
    identifier: values.dpIdentifier.trim(),
    requester_type_code: values.requesterType,
    right_code: WITHDRAWAL_RIGHT_CODE,
    request_details: requestDetails,
    relation_code: values.requester,
    source,
  };
}

const STATUS_ORDER: Record<ConsentStatus, number> = { ACTIVE: 0, WITHDRAWN: 1, EXPIRED: 2, NOT_GIVEN: 3 };

export const sortConsents = (consents: Consent[]) =>
  [...consents].sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status]);

export const consentKey = (consent: Consent) => `${consent.consent_id}:${consent.purpose_code}`;
