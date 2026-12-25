import { Trash2 } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

const REVEAL_WIDTH = 80;
const LOCK_THRESHOLD = 10;
const OPEN_THRESHOLD = 40;
const FULL_DELETE_RATIO = 0.45;
const COLLAPSE_MS = 220;

interface SwipeableBudgetCardProps {
  open: boolean;
  /** Called when this card starts being revealed so the parent can close the others. */
  onOpen: () => void;
  onClose: () => void;
  onTap: () => void;
  onDelete: () => void;
  ariaLabel: string;
  entityLabel?: string;
  variant?: 'card' | 'row';
  children: ReactNode;
}

type GestureMode = 'idle' | 'undecided' | 'horizontal' | 'vertical';

export function SwipeableBudgetCard({
  open,
  onOpen,
  onClose,
  onTap,
  onDelete,
  ariaLabel,
  entityLabel = 'presupuesto',
  variant = 'card',
  children,
}: SwipeableBudgetCardProps) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [offset, setOffset] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [removing, setRemoving] = useState<null | { height: number }>(null);
  const [collapsed, setCollapsed] = useState(false);

  const gesture = useRef<{
    mode: GestureMode;
    startX: number;
    startY: number;
    base: number;
    width: number;
    offset: number;
  }>({ mode: 'idle', startX: 0, startY: 0, base: 0, width: 0, offset: 0 });
  const suppressClick = useRef(false);
  const timers = useRef<number[]>([]);

  useEffect(
    () => () => {
      timers.current.forEach((t) => window.clearTimeout(t));
    },
    []
  );

  // Parent closes this card (another card opened / tap elsewhere)
  useEffect(() => {
    if (!open && gesture.current.mode !== 'horizontal') {
      setOffset(0);
      gesture.current.offset = 0;
    }
  }, [open]);

  const commitDelete = () => {
    const el = wrapperRef.current;
    const width = el?.offsetWidth ?? 360;
    const height = el?.offsetHeight ?? 120;
    setDragging(false);
    setOffset(-width);
    setRemoving({ height });
    timers.current.push(
      window.setTimeout(() => setCollapsed(true), 160),
      window.setTimeout(() => onDelete(), 160 + COLLAPSE_MS)
    );
  };

  const begin = (x: number, y: number) => {
    const width = wrapperRef.current?.offsetWidth ?? 360;
    const base = open ? -REVEAL_WIDTH : 0;
    gesture.current = {
      mode: 'undecided',
      startX: x,
      startY: y,
      base,
      width,
      offset: base,
    };
  };

  const move = (x: number, y: number) => {
    const g = gesture.current;
    if (g.mode === 'idle' || g.mode === 'vertical') return;
    const dx = x - g.startX;
    const dy = y - g.startY;

    if (g.mode === 'undecided') {
      if (Math.abs(dx) > LOCK_THRESHOLD && Math.abs(dx) > Math.abs(dy)) {
        g.mode = 'horizontal';
        setDragging(true);
        onOpen();
      } else if (Math.abs(dy) > LOCK_THRESHOLD) {
        g.mode = 'vertical';
        return;
      } else {
        return;
      }
    }

    const next = Math.max(-g.width, Math.min(0, g.base + dx));
    g.offset = next;
    setOffset(next);
  };

  const end = () => {
    const g = gesture.current;
    const wasHorizontal = g.mode === 'horizontal';
    g.mode = 'idle';
    if (!wasHorizontal) return;

    suppressClick.current = true;
    window.setTimeout(() => {
      suppressClick.current = false;
    }, 350);
    setDragging(false);

    const finalOffset = g.offset;
    if (Math.abs(finalOffset) > g.width * FULL_DELETE_RATIO) {
      commitDelete();
    } else if (finalOffset < -OPEN_THRESHOLD) {
      setOffset(-REVEAL_WIDTH);
      onOpen();
    } else {
      setOffset(0);
      onClose();
    }
  };

  const cancel = () => {
    const g = gesture.current;
    if (g.mode === 'horizontal') {
      end();
    } else {
      g.mode = 'idle';
    }
  };

  const handleClick = () => {
    if (suppressClick.current || removing) return;
    if (open || offset !== 0) {
      setOffset(0);
      onClose();
      return;
    }
    onTap();
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onTap();
    }
  };

  const showRed = offset !== 0 || dragging;
  const slideTransition = dragging ? 'none' : 'transform 250ms cubic-bezier(0.22, 1, 0.36, 1)';
  const isRow = variant === 'row';

  return (
    <div
      ref={wrapperRef}
      className={`relative overflow-hidden ${isRow ? '' : 'rounded-[20px]'}`}
      style={{
        height: removing ? (collapsed ? 0 : removing.height) : undefined,
        marginBottom: isRow ? 0 : collapsed ? 0 : 12,
        opacity: collapsed ? 0 : 1,
        transition: removing
          ? `height ${COLLAPSE_MS}ms ease, margin-bottom ${COLLAPSE_MS}ms ease, opacity ${COLLAPSE_MS}ms ease`
          : undefined,
      }}
      data-swipe-card
    >
      {/* Destructive action revealed behind the card/row */}
      <div
        className="absolute inset-0 flex items-center justify-end"
        style={{
          backgroundColor: '#DC2626',
          opacity: showRed ? 1 : 0,
          transition: showRed ? 'none' : 'opacity 0s linear 260ms',
        }}
        aria-hidden={!open}
      >
        <button
          type="button"
          onClick={commitDelete}
          tabIndex={open ? 0 : -1}
          aria-label={`Eliminar ${entityLabel} ${ariaLabel}`}
          className="h-full min-h-[44px] flex flex-col items-center justify-center gap-1 text-white text-[12px] font-semibold cursor-pointer"
          style={{ width: REVEAL_WIDTH }}
        >
          <Trash2 size={19} strokeWidth={2.25} />
          Eliminar
        </button>
      </div>

      {/* Foreground card or row */}
      <div
        role="button"
        tabIndex={0}
        aria-label={`Editar ${entityLabel} ${ariaLabel}`}
        onKeyDown={handleKeyDown}
        onClick={handleClick}
        onTouchStart={(e) => {
          const t = e.touches[0];
          begin(t.clientX, t.clientY);
        }}
        onTouchMove={(e) => {
          const t = e.touches[0];
          move(t.clientX, t.clientY);
        }}
        onTouchEnd={end}
        onTouchCancel={cancel}
        onPointerDown={(e) => {
          if (e.pointerType !== 'mouse' || e.button !== 0) return;
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            // ignore
          }
          begin(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (e.pointerType !== 'mouse') return;
          move(e.clientX, e.clientY);
        }}
        onPointerUp={(e) => {
          if (e.pointerType !== 'mouse') return;
          end();
        }}
        onPointerCancel={(e) => {
          if (e.pointerType !== 'mouse') return;
          cancel();
        }}
        className="relative cursor-pointer select-none"
        style={{
          touchAction: 'pan-y',
          transform: `translateX(${offset}px)`,
          transition: slideTransition,
          willChange: 'transform',
          backgroundColor: isRow ? 'var(--bg-surface)' : undefined,
        }}
      >
        {children}
      </div>
    </div>
  );
}
