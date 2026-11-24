import type { ChangeEvent, InputHTMLAttributes, ReactNode } from 'react';
import { t } from '../i18n';
import type { LovItem } from '../lovs';
import { control, hint as hintClass, label as labelClass, requiredMark } from './ui';

interface WrapperProps {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  required?: boolean;
  footer?: ReactNode;
  children: ReactNode;
}

function FieldWrapper({ id, label, hint, error, required, footer, children }: WrapperProps) {
  return (
    <div className="mb-4">
      <label htmlFor={id} className={labelClass}>
        {label}
        {required && (
          <span className={requiredMark} aria-hidden="true">
            {' '}*
          </span>
        )}
      </label>
      {hint && (
        <p id={`${id}-hint`} className={hintClass}>
          {hint}
        </p>
      )}
      {children}
      <div className="flex justify-between gap-2">
        {error ? (
          <p id={`${id}-error`} className="mt-1 text-sm text-error-text" role="alert">
            {error}
          </p>
        ) : (
          <span />
        )}
        {footer}
      </div>
    </div>
  );
}

function describedBy(id: string, hint?: string, error?: string) {
  return [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ') || undefined;
}

interface CommonProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  hint?: string;
  error?: string;
  required?: boolean;
  disabled?: boolean;
  maxLength?: number;
}

type TextFieldProps = CommonProps &
  Pick<InputHTMLAttributes<HTMLInputElement>, 'type' | 'inputMode' | 'autoComplete' | 'placeholder' | 'readOnly'>;

export function TextField({
  id,
  label,
  value,
  onChange,
  onBlur,
  hint,
  error,
  required,
  disabled,
  maxLength,
  ...inputProps
}: TextFieldProps) {
  return (
    <FieldWrapper id={id} label={label} hint={hint} error={error} required={required}>
      <input
        id={id}
        name={id}
        className={control(!!error)}
        value={value}
        onChange={(e: ChangeEvent<HTMLInputElement>) => onChange(e.target.value)}
        onBlur={onBlur}
        disabled={disabled}
        maxLength={maxLength}
        required={required}
        aria-required={required}
        aria-invalid={!!error}
        aria-describedby={describedBy(id, hint, error)}
        {...inputProps}
      />
    </FieldWrapper>
  );
}

export function TextAreaField({
  id,
  label,
  value,
  onChange,
  onBlur,
  hint,
  error,
  required,
  disabled,
  maxLength,
}: CommonProps) {
  return (
    <FieldWrapper
      id={id}
      label={label}
      hint={hint}
      error={error}
      required={required}
      footer={
        maxLength ? (
          <span className="mt-1 whitespace-nowrap text-xs text-muted" aria-hidden="true">
            {t.form.charCount(value.length, maxLength)}
          </span>
        ) : null
      }
    >
      <textarea
        id={id}
        name={id}
        className={`${control(!!error)} min-h-28 resize-y`}
        rows={4}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onBlur}
        disabled={disabled}
        maxLength={maxLength}
        required={required}
        aria-required={required}
        aria-invalid={!!error}
        aria-describedby={describedBy(id, hint, error)}
      />
    </FieldWrapper>
  );
}

interface SelectFieldProps extends Omit<CommonProps, 'maxLength'> {
  options: readonly LovItem[];
}

export function SelectField({
  id,
  label,
  value,
  onChange,
  onBlur,
  hint,
  error,
  required,
  disabled,
  options,
}: SelectFieldProps) {
  return (
    <FieldWrapper id={id} label={label} hint={hint} error={error} required={required}>
      <select
        id={id}
        name={id}
        className={control(!!error)}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onBlur}
        disabled={disabled}
        required={required}
        aria-required={required}
        aria-invalid={!!error}
        aria-describedby={describedBy(id, hint, error)}
      >
        <option value="">{t.form.select}</option>
        {options.map((item) => (
          <option key={item.code} value={item.code}>
            {item.display_value}
          </option>
        ))}
      </select>
    </FieldWrapper>
  );
}
