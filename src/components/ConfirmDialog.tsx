import { useEffect, useId, useRef } from 'react';
import { closeDialogSmoothly } from '../utils/dialog';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirmar',
  cancelLabel = 'Cancelar',
  destructive = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      if (!dialog.open) {
        dialog.removeAttribute('data-closing');
        dialog.showModal();
      }
    } else if (dialog.open) {
      void closeDialogSmoothly(dialog);
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleCancel = (event: Event) => {
      event.preventDefault();
      void closeDialogSmoothly(dialog).then(() => onCancel());
    };

    dialog.addEventListener('cancel', handleCancel);
    return () => dialog.removeEventListener('cancel', handleCancel);
  }, [onCancel]);

  const handleCloseAction = (confirm: boolean) => {
    void closeDialogSmoothly(dialogRef.current).then(() => {
      if (confirm) onConfirm();
      else onCancel();
    });
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-describedby={descId}
      className="ios-alert"
    >
      <div className="px-5 pt-5 pb-4 text-center">
        <h1
          id={titleId}
          className="text-[17px] font-semibold tracking-[-0.01em]"
          style={{ color: 'var(--text-primary)' }}
        >
          {title}
        </h1>
        <p
          id={descId}
          className="text-[13px] leading-relaxed mt-1.5"
          style={{ color: 'var(--text-secondary)' }}
        >
          {message}
        </p>
      </div>
      <div
        className="grid grid-cols-2"
        style={{ borderTop: '1px solid var(--border-hairline)' }}
      >
        <button
          type="button"
          autoFocus
          onClick={() => handleCloseAction(false)}
          className="py-3.5 text-[15px] font-medium transition-opacity active:opacity-60 cursor-pointer"
          style={{
            color: 'var(--accent)',
            borderRight: '1px solid var(--border-hairline)',
          }}
        >
          {cancelLabel}
        </button>
        <button
          type="button"
          onClick={() => handleCloseAction(true)}
          className="py-3.5 text-[15px] font-semibold transition-opacity active:opacity-60 cursor-pointer"
          style={{
            color: destructive ? 'var(--danger)' : 'var(--accent)',
          }}
        >
          {confirmLabel}
        </button>
      </div>
    </dialog>
  );
}
