import { useMemo, useRef, useState, type FormEvent } from 'react';
import { dprApi } from '../api/dprApi';
import { Alert } from '../components/Alert';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { SelectField, TextAreaField, TextField } from '../components/FormField';
import type { LaunchSource } from '../config';
import { t } from '../i18n';
import { btn } from '../components/ui';
import { useApps } from '../hooks/useApps';
import { detailKindFor, isWithdrawalRight, type Lookups } from '../lovs';
import { apiErrorMessage, isSessionError } from '../utils/errors';
import {
  ALL_DETAIL_FIELDS,
  MAX_LENGTH,
  buildPayload,
  detailFieldsFor,
  emptyForm,
  identifierHint,
  isRequestDetailsTooLong,
  needsApp,
  needsRequesterInfo,
  validateForm,
  visibleFields,
  type FieldKey,
  type FormValues,
} from '../utils/validation';

const newRequestKey = () =>
  crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;

interface Props {
  lookups: Lookups;
  launchSource: LaunchSource;
  initialFullName?: string;
  onSuccess: (requestRef: string) => void;
  onSessionExpired: (message: string) => void;
}

export function RequestForm({ lookups, launchSource, initialFullName, onSuccess, onSessionExpired }: Props) {
  const [values, setValues] = useState<FormValues>(() => emptyForm(initialFullName));
  const [touched, setTouched] = useState<Partial<Record<FieldKey, boolean>>>({});
  const [submitAttempted, setSubmitAttempted] = useState(false);
  const [pendingRight, setPendingRight] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const inFlight = useRef(false);
  const idempotencyKey = useRef(newRequestKey());

  const showApp = needsApp(values.requesterType);
  const { apps, failed: appsFailed, retry: retryApps } = useApps(showApp);
  const appName = apps?.find((a) => a.code === values.app)?.display_value ?? '';

  const errors = useMemo(() => validateForm(values), [values]);
  const errorFor = (key: FieldKey) => (touched[key] || submitAttempted ? errors[key] : undefined);

  function set(key: FieldKey, value: string) {
    setValues((prev) => ({ ...prev, [key]: value }));
    setSubmitError('');
  }

  function handleRequesterTypeChange(next: string) {
    setValues((prev) => ({ ...prev, requesterType: next, app: needsApp(next) ? prev.app : '' }));
    setSubmitError('');
  }

  const blur = (key: FieldKey) => () => setTouched((prev) => ({ ...prev, [key]: true }));

  const bind = (key: FieldKey) => ({
    id: key,
    value: values[key],
    onChange: (v: string) => set(key, v),
    onBlur: blur(key),
    error: errorFor(key),
    maxLength: MAX_LENGTH[key],
    required: true,
  });

  function handleRightChange(next: string) {
    if (next === values.right) return;
    const hasDetails = detailFieldsFor(values.right).some((k) => values[k].trim() !== '');
    if (hasDetails) setPendingRight(next);
    else applyRight(next);
  }

  function applyRight(next: string) {
    setValues((prev) => {
      const cleared = { ...prev, right: next };
      for (const k of ALL_DETAIL_FIELDS) cleared[k] = '';
      return cleared;
    });
    setTouched((prev) => {
      const copy = { ...prev };
      for (const k of ALL_DETAIL_FIELDS) delete copy[k];
      return copy;
    });
    setPendingRight(null);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (inFlight.current) return;
    setSubmitAttempted(true);
    setSubmitError('');

    const firstInvalid = visibleFields(values).find((k) => errors[k]);
    if (firstInvalid) {
      document.getElementById(firstInvalid)?.focus();
      return;
    }
    if (isRequestDetailsTooLong(values, appName)) {
      setSubmitError(t.msg.detailsTooLong);
      return;
    }

    inFlight.current = true;
    setSubmitting(true);
    try {
      const payload = buildPayload(values, launchSource, idempotencyKey.current, appName);
      const { request_ref } = await dprApi.createRequest(payload);
      onSuccess(request_ref);
    } catch (err) {
      if (launchSource === 'WEB' && isSessionError(err)) {
        onSessionExpired(apiErrorMessage(err));
        return;
      }
      setSubmitError(apiErrorMessage(err));
      inFlight.current = false;
      setSubmitting(false);
    }
  }

  const rightTypes = useMemo(() => lookups.right_types.filter((r) => !isWithdrawalRight(r.code)), [lookups]);
  const right = values.right;
  const detailKind = detailKindFor(right);
  const rightLabel = rightTypes.find((r) => r.code === right)?.display_value ?? right;
  const showRequesterInfo = needsRequesterInfo(values.requester);

  return (
    <>
      <form onSubmit={handleSubmit} noValidate>
        <fieldset disabled={submitting} className="m-0 min-w-0 border-0 p-0">
          <TextField
            {...bind('fullName')}
            label={t.form.fullName}
            autoComplete="name"
          />
          <SelectField
            id="requesterType"
            label={t.form.requesterType}
            value={values.requesterType}
            options={lookups.requester_types}
            onChange={handleRequesterTypeChange}
            onBlur={blur('requesterType')}
            error={errorFor('requesterType')}
            required
          />
          {showApp && (
            <>
              <SelectField
                id="app"
                label={t.form.app}
                value={values.app}
                options={apps ?? []}
                onChange={(v) => set('app', v)}
                onBlur={blur('app')}
                hint={!apps && !appsFailed ? t.msg.loadingApps : undefined}
                error={errorFor('app')}
                disabled={!apps}
                required
              />
              {appsFailed && (
                <div className="mb-4">
                  <Alert variant="error">{t.msg.appsError}</Alert>
                  <button type="button" className={btn.secondary} onClick={retryApps}>
                    {t.cw.tryAgain}
                  </button>
                </div>
              )}
            </>
          )}
          <TextField
            {...bind('identifier')}
            label={t.form.identifier}
            hint={identifierHint(values.requesterType, values.app, appName)}
          />
          <SelectField
            id="right"
            label={t.form.right}
            value={right}
            options={rightTypes}
            onChange={handleRightChange}
            onBlur={blur('right')}
            error={errorFor('right')}
            required
          />

          {right && (
            <fieldset className="mb-4 min-w-0 rounded-lg border border-l-4 border-primary-light border-l-primary bg-primary-light/40 px-3 pt-3">
              <legend className="rounded bg-white px-1.5 font-semibold text-primary">
                {t.form.requestDetailsSection}: {rightLabel}
              </legend>

              {detailKind === 'TEXT' && (
                <TextAreaField {...bind('d1')} label={t.form.d1} />
              )}

              {detailKind === 'NOMINATE' && (
                <>
                  <TextField {...bind('n1')} label={t.form.n1} />
                  <SelectField
                    id="n2"
                    label={t.form.n2}
                    value={values.n2}
                    options={lookups.nominee_relationships}
                    onChange={(v) => set('n2', v)}
                    onBlur={blur('n2')}
                    error={errorFor('n2')}
                    required
                  />
                  <TextField {...bind('n3')} label={t.form.n3} />
                </>
              )}

              {detailKind === 'UPDATE' && (
                <>
                  <TextField {...bind('c1')} label={t.form.c1} />
                  <TextField {...bind('c2')} label={t.form.c2} />
                  <TextField {...bind('c3')} label={t.form.c3} />
                  <TextAreaField {...bind('c4')} label={t.form.c4} />
                </>
              )}
            </fieldset>
          )}

          <SelectField
            id="requester"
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
              <TextField
                {...bind('requesterDetails')}
                label={t.form.requesterDetails}
              />
              <TextField
                {...bind('requesterContact')}
                label={t.form.requesterContact}
              />
            </>
          )}
        </fieldset>

        {submitError && <Alert variant="error">{submitError}</Alert>}

        <button type="submit" className={`${btn.primary} mt-2 w-full`} disabled={submitting}>
          {submitting ? t.form.submitting : t.form.submit}
        </button>
      </form>

      <ConfirmDialog
        open={pendingRight !== null}
        message={t.msg.rightChange}
        onConfirm={() => pendingRight !== null && applyRight(pendingRight)}
        onCancel={() => setPendingRight(null)}
      />
    </>
  );
}
