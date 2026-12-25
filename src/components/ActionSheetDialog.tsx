import { useEffect, useId, useRef, type ReactNode } from 'react';
import { attachBackdropLightDismiss, closeDialogSmoothly } from '../utils/dialog';

export interface ActionSheetItem {
  id: string;
  label: string;
  subtitle?: string;
  icon?: ReactNode;
  destructive?: boolean;
  onSelect: () => void;
}

interface ActionSheetDialogProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  items: ActionSheetItem[];
  cancelLabel?: string;
}

export function ActionSheetDialog({
  open,
  onClose,
  title,
  subtitle,
  items,
  cancelLabel = 'Cancelar',
}: ActionSheetDialogProps) {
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

  const dismiss = () => {
    void closeDialogSmoothly(dialogRef.current).then(() => onClose());
  };

  const handleSelect = (item: ActionSheetItem) => {
    void closeDialogSmoothly(dialogRef.current).then(() => {
      onClose();
      item.onSelect();
    });
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={title ? titleId : undefined}
      aria-label={title ? undefined : 'Opciones'}
      className="ios-action-sheet"
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="space-y-2.5 px-3 pb-2 safe-bottom-sheet">
        <div
          className="rounded-[18px] overflow-hidden shadow-2xl"
          style={{
            backgroundColor: 'var(--bg-elevated)',
            border: '1px solid var(--border-strong)',
          }}
        >
          {(title || subtitle) && (
            <div
              className="px-4 py-3 text-center"
              style={{ borderBottom: '1px solid var(--border-hairline)' }}
            >
              {title && (
                <h1
                  id={titleId}
                  className="text-[13px] font-semibold truncate"
                  style={{ color: 'var(--text-primary)' }}
                >
                  {title}
                </h1>
              )}
              {subtitle && (
                <p
                  className="text-[11.5px] mt-0.5 truncate"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  {subtitle}
                </p>
              )}
            </div>
          )}

          <div className="hairline-list">
            {items.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelect(item)}
                className="w-full min-h-[52px] px-4 py-3 flex items-center gap-3 text-left transition-colors active:opacity-65 cursor-pointer"
                style={{
                  color: item.destructive ? 'var(--danger)' : 'var(--text-primary)',
                }}
              >
                {item.icon && (
                  <span
                    className="shrink-0 flex items-center justify-center w-5"
                    style={{
                      color: item.destructive ? 'var(--danger)' : 'var(--accent)',
                    }}
                  >
                    {item.icon}
                  </span>
                )}
                <span className="min-w-0 flex-1">
                  <span className="block text-[15.5px] font-medium leading-snug">
                    {item.label}
                  </span>
                  {item.subtitle && (
                    <span
                      className="block text-[11.5px] mt-0.5 truncate"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      {item.subtitle}
                    </span>
                  )}
                </span>
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={dismiss}
          className="w-full min-h-[52px] rounded-[18px] text-[16px] font-semibold transition-transform active:scale-[0.985] cursor-pointer shadow-xl"
          style={{
            backgroundColor: 'var(--bg-elevated)',
            color: 'var(--accent)',
            border: '1px solid var(--border-strong)',
          }}
        >
          {cancelLabel}
        </button>
      </div>
    </dialog>
  );
}
