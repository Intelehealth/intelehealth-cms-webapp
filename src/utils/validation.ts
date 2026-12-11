import type { CreateRequestPayload } from '../api/types';
import { REQUEST_DETAILS_MAX, type LaunchSource } from '../config';
import { t } from '../i18n';
import { PATIENT_CODE, SELF_CODE, detailKindFor } from '../lovs';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const NAME_RE = /^[\p{L}\p{M} .'’-]+$/u;
const MOBILE_RE = /^(?:\+91|91|0)?([6-9]\d{9})$/;

export const isValidEmail = (value: string) => value.length <= 254 && EMAIL_RE.test(value.trim());

export function parseMobile(value: string): string | null {
  const match = value.replace(/[\s-]/g, '').match(MOBILE_RE);
  return match ? `+91${match[1]}` : null;
}

export interface FormValues {
  fullName: string;
  identifier: string;
  requesterType: string;
  app: string;
  right: string;
  requester: string;
  requesterDetails: string;
  requesterContact: string;
  d1: string;
  n1: string;
  n2: string;
  n3: string;
  c1: string;
  c2: string;
  c3: string;
  c4: string;
}

export type FieldKey = keyof FormValues;
export type FormErrors = Partial<Record<FieldKey, string>>;

export const emptyForm = (fullName = ''): FormValues => ({
  fullName,
  identifier: '',
  requesterType: '',
  app: '',
  right: '',
  requester: '',
  requesterDetails: '',
  requesterContact: '',
  d1: '',
  n1: '',
  n2: '',
  n3: '',
  c1: '',
  c2: '',
  c3: '',
  c4: '',
});

export function detailFieldsFor(rightCode: string): FieldKey[] {
  switch (detailKindFor(rightCode)) {
    case 'TEXT':
      return ['d1'];
    case 'NOMINATE':
      return ['n1', 'n2', 'n3'];
    case 'UPDATE':
      return ['c1', 'c2', 'c3', 'c4'];
    default:
      return [];
  }
}

export const ALL_DETAIL_FIELDS: FieldKey[] = ['d1', 'n1', 'n2', 'n3', 'c1', 'c2', 'c3', 'c4'];

export const needsRequesterInfo = (requester: string) => requester !== '' && requester !== SELF_CODE;

export const needsApp = (requesterType: string) => requesterType === PATIENT_CODE;

export function identifierHint(requesterType: string, appId: string, appName: string): string | undefined {
  const hints = t.form.identifierHint;
  if (!requesterType) return hints.selectType;
  if (!needsApp(requesterType)) return hints.other;
  if (!appId) return hints.selectApp;
  return hints.byAppPrefix[appName.trim().slice(0, 3).toLowerCase()];
}

export function visibleFields(values: FormValues): FieldKey[] {
  return [
    'fullName',
    'requesterType',
    ...(needsApp(values.requesterType) ? (['app'] as const) : []),
    'identifier',
    'right',
    ...detailFieldsFor(values.right),
    'requester',
    ...(needsRequesterInfo(values.requester) ? (['requesterDetails', 'requesterContact'] as const) : []),
  ];
}

export const MAX_LENGTH: Partial<Record<FieldKey, number>> = {
  fullName: 100,
  identifier: 50,
  requesterDetails: 200,
  requesterContact: 254,
  d1: 2000,
  n1: 100,
  n3: 254,
  c1: 100,
  c2: 400,
  c3: 400,
  c4: 800,
};

const MIN_LENGTH: Partial<Record<FieldKey, number>> = {
  fullName: 2,
  d1: 10,
  n1: 2,
  c1: 2,
  c4: 10,
};

function validateField(key: FieldKey, values: FormValues): string | undefined {
  const value = values[key].trim();
  if (!value) return t.msg.required;

  const min = MIN_LENGTH[key];
  const max = MAX_LENGTH[key];
  if (min && value.length < min) return t.msg.minLength(min);
  if (max && value.length > max) return t.msg.maxLength(max);

  switch (key) {
    case 'fullName':
    case 'n1':
      return NAME_RE.test(value) ? undefined : t.msg.invalidName;
    case 'n3':
      return parseMobile(value) || isValidEmail(value) ? undefined : t.msg.invalidNomineeContact;
    case 'c3':
      return value.toLowerCase() === values.c2.trim().toLowerCase() ? t.msg.sameAsExisting : undefined;
  }
  return undefined;
}

export function validateForm(values: FormValues): FormErrors {
  const errors: FormErrors = {};
  for (const key of visibleFields(values)) {
    const error = validateField(key, values);
    if (error) errors[key] = error;
  }
  return errors;
}

export function buildRequestDetails(values: FormValues, appName = ''): string {
  const appInfo = needsApp(values.requesterType) ? { app_id: values.app, app_name: appName } : null;
  const requesterInfo = needsRequesterInfo(values.requester)
    ? {
        requester_details: values.requesterDetails.trim(),
        requester_contact: values.requesterContact.trim(),
      }
    : null;

  switch (detailKindFor(values.right)) {
    case 'NOMINATE': {
      const contact = values.n3.trim();
      const mobile = parseMobile(contact);
      return JSON.stringify({
        nominee_name: values.n1.trim(),
        relationship: values.n2,
        nominee_contact: mobile ?? contact,
        contact_type: mobile ? 'MOBILE' : 'EMAIL',
        ...appInfo,
        ...requesterInfo,
      });
    }
    case 'UPDATE':
      return JSON.stringify({
        field_to_correct: values.c1.trim(),
        existing_value: values.c2.trim(),
        requested_value: values.c3.trim(),
        reason: values.c4.trim(),
        ...appInfo,
        ...requesterInfo,
      });
    default:
      return requesterInfo || appInfo
        ? JSON.stringify({ details: values.d1.trim(), ...appInfo, ...requesterInfo })
        : values.d1.trim();
  }
}

export const isRequestDetailsTooLong = (values: FormValues, appName = '') =>
  buildRequestDetails(values, appName).length > REQUEST_DETAILS_MAX;

export function buildPayload(
  values: FormValues,
  source: LaunchSource,
  idempotencyKey: string,
  appName = '',
): CreateRequestPayload {
  return {
    idempotency_key: idempotencyKey,
    full_name: values.fullName.trim(),
    identifier: values.identifier.trim(),
    requester_type_code: values.requesterType,
    right_code: values.right,
    request_details: buildRequestDetails(values, appName),
    relation_code: values.requester,
    source,
  };
}
