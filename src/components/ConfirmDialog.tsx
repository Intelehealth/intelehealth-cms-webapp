import { useEffect, useRef } from 'react';
import { t } from '../i18n';
import { btn } from './ui';

interface Props {
  open: boolean;
  message: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({ open, message, onConfirm, onCancel }: Props) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      className="m-auto w-[min(420px,calc(100vw-32px))] rounded-lg p-5 shadow-xl backdrop:bg-black/45"
      aria-labelledby="confirm-message"
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
    >
      <p id="confirm-message" className="mb-5">
        {message}
      </p>
      <div className="flex justify-end gap-3">
        <button type="button" className={btn.secondary} onClick={onCancel}>
          {t.dialog.cancel}
        </button>
        <button type="button" className={btn.primary} onClick={onConfirm} autoFocus>
          {t.dialog.continue}
        </button>
      </div>
    </dialog>
  );
}
