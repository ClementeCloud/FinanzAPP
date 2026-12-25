import { X } from 'lucide-react';
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { attachBackdropLightDismiss, closeDialogSmoothly } from '../utils/dialog';

interface BottomSheetDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: ReactNode;
}

export function BottomSheetDialog({
  open,
  onClose,
  title,
  subtitle,
  children,
}: BottomSheetDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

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
      void closeDialogSmoothly(dialog).then(() => onClose());
    };

    const handleClose = () => {
      dialog.returnValue = '';
      onClose();
    };

    dialog.addEventListener('cancel', handleCancel);
    dialog.addEventListener('close', handleClose);
    const detachLightDismiss = attachBackdropLightDismiss(dialog, () => {
      void closeDialogSmoothly(dialog).then(() => onClose());
    });

    return () => {
      dialog.removeEventListener('cancel', handleCancel);
      dialog.removeEventListener('close', handleClose);
      detachLightDismiss();
    };
  }, [onClose]);

  const requestClose = () => {
    void closeDialogSmoothly(dialogRef.current).then(() => onClose());
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      className="ios-sheet"
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      {/* Grab handle */}
      <div className="flex justify-center pt-2.5 pb-1 shrink-0">
        <div
          className="h-1 w-9 rounded-full"
          style={{ backgroundColor: 'var(--border-strong)' }}
          aria-hidden="true"
        />
      </div>

      {/* Sheet Header */}
      <div
        className="flex items-center justify-between px-5 pt-1 pb-3.5 shrink-0"
        style={{ borderBottom: '1px solid var(--border-hairline)' }}
      >
        <div className="min-w-0">
          <h1
            id={titleId}
            className="text-[18px] font-semibold tracking-[-0.015em] truncate"
            style={{ color: 'var(--text-primary)' }}
          >
            {title}
          </h1>
          {subtitle && (
            <p className="text-[12px] mt-0.5 truncate" style={{ color: 'var(--text-secondary)' }}>
              {subtitle}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={requestClose}
          aria-label="Cerrar"
          className="h-8 w-8 rounded-full flex items-center justify-center transition-transform active:scale-90 cursor-pointer shrink-0 ml-3"
          style={{
            backgroundColor: 'var(--bg-grouped)',
            color: 'var(--text-secondary)',
          }}
        >
          <X size={17} strokeWidth={2.2} />
        </button>
      </div>

      {/* Scrollable Sheet Body */}
      <div className="overflow-y-auto px-5 pt-4 safe-bottom-sheet flex-1">{children}</div>
    </dialog>
  );
}
