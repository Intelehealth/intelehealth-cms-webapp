import { useEffect, useRef } from 'react';
import { t } from '../i18n';
import { btn, card, cardTitle } from '../components/ui';

interface Props {
  requestId: string;
  onDone: () => void;
}

export function SuccessPage({ requestId, onDone }: Props) {
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  return (
    <section className={`${card} text-center`} aria-labelledby="success-title">
      <div className="mx-auto mt-2 mb-3 flex size-14 items-center justify-center rounded-full bg-accent-light text-3xl font-bold text-success" aria-hidden="true">
        ✓
      </div>
      <h2 id="success-title" className={cardTitle} tabIndex={-1} ref={headingRef}>
        {t.success.title}
      </h2>
      <p role="status" className="mb-5 text-lg [overflow-wrap:anywhere]">
        {t.msg.submitSuccess(requestId)}
      </p>
      <button type="button" className={btn.secondary} onClick={onDone}>
        {t.success.another}
      </button>
    </section>
  );
}
