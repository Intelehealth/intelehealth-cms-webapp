import type { Consent, ConsentStatus } from '../api/types';
import { t } from '../i18n';
import { consentKey } from '../utils/withdrawal';

const badgeStyle: Record<string, string> = {
  ACTIVE: 'bg-accent-light text-success',
  WITHDRAWN: 'bg-gray-100 text-muted',
  EXPIRED: 'bg-gray-100 text-muted',
  NOT_GIVEN: 'bg-gray-100 text-muted',
  REQUESTED: 'bg-primary-light text-primary',
};

function formatDate(value: string | null) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

const titleCase = (value: string) =>
  value.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());

interface SwitchProps {
  checked: boolean;
  disabled: boolean;
  label: string;
  onChange: () => void;
}

function Switch({ checked, disabled, label, onChange }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={onChange}
      className={
        'relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full transition-colors ' +
        'focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-primary/35 ' +
        'disabled:cursor-not-allowed disabled:opacity-50 ' +
        (checked ? 'bg-primary' : 'bg-line')
      }
    >
      <span
        aria-hidden="true"
        className={`inline-block size-5 rounded-full bg-white shadow transition-transform ${checked ? 'translate-x-6' : 'translate-x-1'}`}
      />
    </button>
  );
}

interface Props {
  consents: Consent[];
  changes: Record<string, ConsentStatus>;
  expanded: Set<string>;
  requestedIds: ReadonlySet<string>;
  onToggle: (consent: Consent) => void;
  onExpand: (consentId: string) => void;
}

export function ConsentList({ consents, changes, expanded, requestedIds, onToggle, onExpand }: Props) {
  return (
    <ul className="m-0 mb-4 list-none space-y-2 p-0">
      {consents.map((consent, index) => {
        const id = consentKey(consent);
        const requested = requestedIds.has(id) && consent.status === 'ACTIVE';
        const target = changes[id] ?? consent.status;
        const changed = id in changes;
        const isOpen = expanded.has(id);
        const badge = requested ? 'REQUESTED' : consent.status;
        const panelId = `consent-panel-${index}`;
        const categories = Array.isArray(consent.data_categories)
          ? consent.data_categories.join(', ')
          : consent.data_categories;
        const consentedAt = [formatDate(consent.consented_at), consent.channel && titleCase(consent.channel)]
          .filter(Boolean)
          .join(' · ');
        const rows: [string, string | null][] = [
          [t.cw.description, consent.purpose_description],
          [t.cw.dataCategories, categories],
          [t.cw.consentedAt, consentedAt || null],
          [t.cw.noticeVersion, consent.notice_version],
          [t.cw.withdrawnAt, consent.status === 'WITHDRAWN' ? formatDate(consent.withdrawn_at) : null],
        ];

        return (
          <li
            key={id}
            className={`rounded-lg border ${changed ? 'border-primary bg-primary-light/30' : 'border-primary-light bg-white'}`}
          >
            <div className="flex items-center gap-3 px-3 py-2.5">
              <button
                type="button"
                className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-2 text-left focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-primary/35"
                aria-expanded={isOpen}
                aria-controls={panelId}
                onClick={() => onExpand(id)}
              >
                <span aria-hidden="true" className={`text-muted transition-transform ${isOpen ? 'rotate-90' : ''}`}>
                  ›
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-medium text-dark [overflow-wrap:anywhere]">{consent.purpose_name}</span>
                  <span className="mt-0.5 flex flex-wrap items-center gap-1.5">
                    <span className={`rounded px-1.5 py-0.5 text-xs font-medium ${badgeStyle[badge]}`}>
                      {t.cw.status[badge]}
                    </span>
                    {changed && (
                      <span className="text-xs font-medium text-primary">
                        {t.cw.marked}
                      </span>
                    )}
                  </span>
                </span>
              </button>
              <Switch
                checked={target === 'ACTIVE' && !requested}
                disabled={consent.status !== 'ACTIVE' || requested}
                label={t.cw.toggleLabel(consent.purpose_name)}
                onChange={() => onToggle(consent)}
              />
            </div>
            {isOpen && (
              <dl id={panelId} className="m-0 border-t border-primary-light px-3 py-2.5 text-sm">
                {rows
                  .filter(([, value]) => value)
                  .map(([label, value]) => (
                    <div key={label} className="mb-2 last:mb-0">
                      <dt className="text-muted">{label}</dt>
                      <dd className="m-0 text-dark [overflow-wrap:anywhere]">{value}</dd>
                    </div>
                  ))}
              </dl>
            )}
          </li>
        );
      })}
    </ul>
  );
}
