import { useRef, useState, type KeyboardEvent } from 'react';
import { Alert } from '../components/Alert';
import { card } from '../components/ui';
import type { LaunchSource } from '../config';
import { useLookups } from '../hooks/useLookups';
import { t } from '../i18n';
import { ConsentWithdrawalForm, type WithdrawalSummary } from './ConsentWithdrawalForm';
import { RequestForm } from './RequestForm';

export type TabId = 'withdrawal' | 'otherRights';

const TABS: { id: TabId; label: string }[] = [
  { id: 'withdrawal', label: t.tabs.withdrawal },
  { id: 'otherRights', label: t.tabs.otherRights },
];

interface Props {
  launchSource: LaunchSource;
  initialTab?: TabId;
  initialFullName?: string;
  verifiedEmail?: string;
  requestedIds: ReadonlySet<string>;
  onSuccess: (requestRef: string, summary?: WithdrawalSummary) => void;
  onSessionExpired: (message: string) => void;
}

export function RequestTabs({ launchSource, initialTab = 'withdrawal', initialFullName, verifiedEmail, requestedIds, onSuccess, onSessionExpired }: Props) {
  const { lookups, usedFallback } = useLookups();
  const [active, setActive] = useState<TabId>(initialTab);
  const tabRefs = useRef<Record<TabId, HTMLButtonElement | null>>({ withdrawal: null, otherRights: null });

  function onTabKeyDown(e: KeyboardEvent) {
    const index = TABS.findIndex((tab) => tab.id === active);
    let next = index;
    if (e.key === 'ArrowRight') next = (index + 1) % TABS.length;
    else if (e.key === 'ArrowLeft') next = (index - 1 + TABS.length) % TABS.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = TABS.length - 1;
    else return;
    e.preventDefault();
    setActive(TABS[next].id);
    tabRefs.current[TABS[next].id]?.focus();
  }

  if (!lookups) {
    return (
      <section className={card} aria-busy="true">
        <p className="text-muted">{t.loading}</p>
      </section>
    );
  }

  return (
    <section className={`${card} pt-0 sm:pt-0`}>
      <div
        role="tablist"
        aria-label={t.tabs.label}
        className="sticky top-0 z-10 -mx-4 mb-5 flex border-b border-primary-light bg-white sm:-mx-7"
        onKeyDown={onTabKeyDown}
      >
        {TABS.map((tab) => {
          const selected = tab.id === active;
          return (
            <button
              key={tab.id}
              ref={(el) => {
                tabRefs.current[tab.id] = el;
              }}
              type="button"
              role="tab"
              id={`tab-${tab.id}`}
              aria-selected={selected}
              aria-controls={`panel-${tab.id}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => setActive(tab.id)}
              className={
                'flex-1 cursor-pointer border-b-3 px-2 py-3.5 text-sm leading-snug font-semibold transition-colors sm:text-base ' +
                'focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-primary/35 focus-visible:ring-inset ' +
                (selected ? 'border-primary text-primary' : 'border-transparent text-muted hover:text-dark')
              }
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {usedFallback && <Alert variant="info">{t.lookupsFallback}</Alert>}

      <div role="tabpanel" id="panel-withdrawal" aria-labelledby="tab-withdrawal" hidden={active !== 'withdrawal'}>
        <ConsentWithdrawalForm
          lookups={lookups}
          launchSource={launchSource}
          initialFullName={initialFullName}
          verifiedEmail={verifiedEmail}
          requestedIds={requestedIds}
          onSuccess={onSuccess}
          onSessionExpired={onSessionExpired}
        />
      </div>
      <div role="tabpanel" id="panel-otherRights" aria-labelledby="tab-otherRights" hidden={active !== 'otherRights'}>
        <RequestForm
          lookups={lookups}
          launchSource={launchSource}
          initialFullName={initialFullName}
          onSuccess={(ref) => onSuccess(ref)}
          onSessionExpired={onSessionExpired}
        />
      </div>
    </section>
  );
}
