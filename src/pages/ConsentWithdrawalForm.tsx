import { useMemo, useRef, useState, type FormEvent } from 'react';
import { dprApi } from '../api/dprApi';
import { ApiError, type Consent, type ConsentStatus, type CreateRequestPayload } from '../api/types';
import { Alert } from '../components/Alert';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { ConsentList } from '../components/ConsentList';
import { SelectField, TextAreaField, TextField } from '../components/FormField';
import { btn, cardTitle } from '../components/ui';
import type { LaunchSource } from '../config';
import { t } from '../i18n';
import { PATIENT_CODE, SELF_CODE, type Lookups } from '../lovs';
import { apiErrorMessage, isSessionError } from '../utils/errors';
import { needsRequesterInfo } from '../utils/validation';
import {
  WITHDRAWAL_MAX,
  buildWithdrawalDetails,
  buildWithdrawalPayload,
  consentKey,
  emptyWithdrawal,
  identityFields,
  isPatient,
  isWithdrawalTooLong,
  sortConsents,
  validateWithdrawal,
  type ConsentChange,
  type WithdrawalKey,
  type WithdrawalValues,
} from '../utils/withdrawal';

const newRequestKey = () =>
  crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;

type View =
  | { state: 'idle' }
  | { state: 'loading' }
  | { state: 'loaded'; consents: Consent[] }
  | { state: 'empty' }
  | { state: 'error'; message: string }
  | { state: 'notLinked' };

type ResetKey = 'requesterType' | 'requester' | 'dpIdentifier';

export interface WithdrawalSummary {
  withdrawn: string[];
  consentIds: string[];
}

interface Props {
  lookups: Lookups;
  launchSource: LaunchSource;
  initialFullName?: string;
  verifiedEmail?: string;
  requestedIds: ReadonlySet<string>;
  onSuccess: (requestRef: string, summary: WithdrawalSummary) => void;
  onSessionExpired: (message: string) => void;
}

export function ConsentWithdrawalForm({
  lookups,
  launchSource,
  initialFullName,
  verifiedEmail,
  requestedIds,
  onSuccess,
  onSessionExpired,
}: Props) {
  const isApp = launchSource === 'APP';
  const [values, setValues] = useState<WithdrawalValues>(() =>
    emptyWithdrawal(initialFullName, isApp ? PATIENT_CODE : ''),
  );
  const [touched, setTouched] = useState<Partial<Record<WithdrawalKey, boolean>>>({});
  const [view, setView] = useState<View>({ state: 'idle' });
  const [changes, setChanges] = useState<Record<string, ConsentStatus>>({});
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [pendingReset, setPendingReset] = useState<{ key: ResetKey; value: string } | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const inFlight = useRef(false);
  const idempotencyKey = useRef(newRequestKey());
  const lastPayload = useRef<{ signature: string; payload: CreateRequestPayload } | null>(null);

  const emailLocked =
    !isApp && !!verifiedEmail && values.requester === SELF_CODE && values.requesterType !== '' && !isPatient(values.requesterType);
  const effective = useMemo(
    () => (emailLocked ? { ...values, dpIdentifier: verifiedEmail! } : values),
    [values, emailLocked, verifiedEmail],
  );

  const fallbackMode = view.state === 'notLinked';
  const errors = useMemo(() => validateWithdrawal(effective, fallbackMode), [effective, fallbackMode]);
  const identityValid = identityFields(effective).every((k) => !errors[k]);
  const errorFor = (key: WithdrawalKey) => (touched[key] ? errors[key] : undefined);

  const consents = view.state === 'loaded' ? view.consents : [];
  const changeList: ConsentChange[] = consents
    .filter((c) => consentKey(c) in changes)
    .map((consent) => ({ consent, to: changes[consentKey(consent)] }));
  const withdrawing = changeList.map((c) => c.consent.purpose_name);

  const canSubmit =
    identityValid &&
    !submitting &&
    (view.state === 'loaded' ? changeList.length > 0 : fallbackMode && !errors.withdrawalDetails);

  function resetConsents() {
    setView({ state: 'idle' });
    setChanges({});
    setExpanded(new Set());
    setSubmitError('');
  }

  function applyChange(key: WithdrawalKey, value: string) {
    setValues((prev) => {
      const next = { ...prev, [key]: value };
      if (key === 'requesterType') next.dpIdentifier = '';
      if (key === 'requester' && value !== SELF_CODE && emailLocked) next.dpIdentifier = '';
      return next;
    });
    if (key === 'requesterType') setTouched((prev) => ({ ...prev, dpIdentifier: false }));
    setSubmitError('');
  }

  function set(key: WithdrawalKey, value: string) {
    if (value === values[key]) return;
    const resetsConsents = key === 'requesterType' || key === 'requester' || key === 'dpIdentifier';
    if (resetsConsents && view.state !== 'idle') {
      setPendingReset({ key, value });
      return;
    }
    applyChange(key, value);
  }

  function confirmReset() {
    if (!pendingReset) return;
    applyChange(pendingReset.key, pendingReset.value);
    resetConsents();
    setPendingReset(null);
  }

  const blur = (key: WithdrawalKey) => () => setTouched((prev) => ({ ...prev, [key]: true }));

  const bind = (key: WithdrawalKey) => ({
    id: `cw-${key}`,
    value: effective[key],
    onChange: (v: string) => set(key, v),
    onBlur: blur(key),
    error: errorFor(key),
    maxLength: WITHDRAWAL_MAX[key],
    required: true,
  });

  function touchAndFocusFirst(keys: WithdrawalKey[]) {
    setTouched((prev) => ({ ...prev, ...Object.fromEntries(keys.map((k) => [k, true])) }));
    const first = keys.find((k) => errors[k]);
    if (first) document.getElementById(`cw-${first}`)?.focus();
    return !first;
  }

  async function loadConsents() {
    if (!touchAndFocusFirst(identityFields(effective))) return;
    setView({ state: 'loading' });
    setChanges({});
    setExpanded(new Set());
    setSubmitError('');
    try {
      const res = await dprApi.getConsents({
        source: launchSource,
        identifier: effective.dpIdentifier.trim(),
        requester_type_code: effective.requesterType,
        relation_code: effective.requester,
      });
      if (!res.linked) setView({ state: 'notLinked' });
      else if (res.consents.length === 0) setView({ state: 'empty' });
      else setView({ state: 'loaded', consents: sortConsents(res.consents) });
    } catch (err) {
      if (!isApp && isSessionError(err)) {
        onSessionExpired(t.msg.sessionExpired);
        return;
      }
      const rateLimited = err instanceof ApiError && err.code === 'RATE_LIMITED';
      setView({ state: 'error', message: rateLimited ? t.msg.rateLimited : t.msg.consentsError });
    }
  }

  function toggle(consent: Consent) {
    if (consent.status !== 'ACTIVE') return;
    const id = consentKey(consent);
    const withdraw = !(id in changes);
    setChanges((prev) => {
      const copy = { ...prev };
      if (withdraw) copy[id] = 'WITHDRAWN';
      else delete copy[id];
      return copy;
    });
    if (withdraw) setExpanded((prev) => new Set(prev).add(id));
    setSubmitError('');
  }

  function toggleExpanded(id: string) {
    setExpanded((prev) => {
      const copy = new Set(prev);
      if (copy.has(id)) copy.delete(id);
      else copy.add(id);
      return copy;
    });
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (inFlight.current) return;
    setSubmitError('');
    const keys = [...identityFields(effective), ...(fallbackMode ? (['withdrawalDetails'] as const) : [])];
    if (!touchAndFocusFirst(keys)) return;

    if (fallbackMode) {
      void send(null);
      return;
    }
    if (changeList.length === 0) return;
    if (isWithdrawalTooLong(effective, changeList)) {
      setSubmitError(t.msg.tooManyConsents);
      return;
    }
    setConfirmOpen(true);
  }

  async function send(list: ConsentChange[] | null) {
    setConfirmOpen(false);
    const signature = buildWithdrawalDetails(effective, list);
    const payload =
      lastPayload.current?.signature === signature
        ? lastPayload.current.payload
        : buildWithdrawalPayload(
            effective,
            buildWithdrawalDetails(effective, list, true),
            launchSource,
            idempotencyKey.current,
          );
    lastPayload.current = { signature, payload };

    inFlight.current = true;
    setSubmitting(true);
    try {
      const { request_ref } = await dprApi.createRequest(payload);
      onSuccess(request_ref, {
        withdrawn: withdrawing,
        consentIds: (list ?? []).map((c) => consentKey(c.consent)),
      });
    } catch (err) {
      if (!isApp && isSessionError(err)) {
        onSessionExpired(apiErrorMessage(err));
        return;
      }
      setSubmitError(apiErrorMessage(err));
      inFlight.current = false;
      setSubmitting(false);
    }
  }

  const loading = view.state === 'loading';
  const showRequesterInfo = needsRequesterInfo(values.requester);
  const patient = isPatient(values.requesterType);
  const identifierLabel = !values.requesterType
    ? t.cw.dpIdentifier
    : patient
      ? t.cw.dpIdentifierPatient
      : t.cw.dpIdentifierEmail;

  return (
    <>
      <form onSubmit={handleSubmit} noValidate>
        <fieldset disabled={submitting || loading} className="m-0 min-w-0 border-0 p-0">
          <TextField {...bind('fullName')} label={t.form.fullName} autoComplete="name" />
          <SelectField
            id="cw-requesterType"
            label={t.form.requesterType}
            value={values.requesterType}
            options={lookups.requester_types}
            onChange={(v) => set('requesterType', v)}
            onBlur={blur('requesterType')}
            error={errorFor('requesterType')}
            disabled={isApp}
            required
          />
          <SelectField
            id="cw-requester"
            label={t.form.requester}
            value={values.requester}
            options={lookups.requester_relations}
            onChange={(v) => set('requester', v)}
            onBlur={blur('requester')}
            error={errorFor('requester')}
            required
          />
          {showRequesterInfo && (
            <>
              <TextField {...bind('requesterDetails')} label={t.form.requesterDetails} />
              <TextField {...bind('requesterContact')} label={t.form.requesterContact} />
            </>
          )}
          <TextField
            {...bind('dpIdentifier')}
            label={identifierLabel}
            type={patient ? 'text' : 'email'}
            inputMode={patient ? 'text' : 'email'}
            autoComplete="off"
            readOnly={emailLocked}
          />

          {view.state !== 'loaded' && view.state !== 'notLinked' && (
            <button
              type="button"
              className={`${btn.secondary} mb-4 w-full`}
              disabled={!identityValid || loading}
              onClick={loadConsents}
            >
              {t.cw.viewConsents}
            </button>
          )}
        </fieldset>

        <div aria-live="polite">
          {loading && <Alert variant="info">{t.msg.loadingConsents}</Alert>}
          {view.state === 'empty' && <Alert variant="info">{t.msg.noConsents}</Alert>}
          {view.state === 'error' && (
            <div className="mb-4">
              <Alert variant="error">{view.message}</Alert>
              <button type="button" className={btn.secondary} onClick={loadConsents}>
                {t.cw.tryAgain}
              </button>
            </div>
          )}
        </div>

        {view.state === 'loaded' && (
          <section aria-labelledby="consents-title">
            <div className="mb-2 flex items-baseline justify-between gap-2">
              <h3 id="consents-title" className={`${cardTitle} mb-0 text-base`}>
                {t.cw.consentsTitle}
              </h3>
              <span className="text-sm text-muted" aria-live="polite">
                {changeList.length > 0 && t.cw.changes(changeList.length)}
              </span>
            </div>
            <fieldset disabled={submitting} className="m-0 min-w-0 border-0 p-0">
              <ConsentList
                consents={consents}
                changes={changes}
                expanded={expanded}
                requestedIds={requestedIds}
                onToggle={toggle}
                onExpand={toggleExpanded}
              />
            </fieldset>
          </section>
        )}

        {fallbackMode && (
          <>
            <Alert variant="info">{t.msg.notLinked}</Alert>
            <fieldset disabled={submitting} className="m-0 min-w-0 border-0 p-0">
              <TextAreaField {...bind('withdrawalDetails')} label={t.cw.withdrawalDetails} />
            </fieldset>
          </>
        )}

        {submitError && <Alert variant="error">{submitError}</Alert>}

        {(view.state === 'loaded' || fallbackMode) && (
          <button type="submit" className={`${btn.primary} mt-2 w-full`} disabled={!canSubmit}>
            {submitting ? t.form.submitting : t.form.submit}
          </button>
        )}
      </form>

      <ConfirmDialog
        open={pendingReset !== null}
        message={t.msg.consentsReset}
        onConfirm={confirmReset}
        onCancel={() => setPendingReset(null)}
      />

      <ConfirmDialog
        open={confirmOpen}
        confirmLabel={t.cw.confirm}
        message={
          <>
            <p className="mb-1">{t.msg.withdrawConfirm}</p>
            <ul className="mb-3 list-disc pl-5 font-medium">
              {withdrawing.map((name, i) => (
                <li key={i}>{name}</li>
              ))}
            </ul>
            <p>{t.msg.continueQuestion}</p>
          </>
        }
        onConfirm={() => void send(changeList)}
        onCancel={() => setConfirmOpen(false)}
      />
    </>
  );
}
