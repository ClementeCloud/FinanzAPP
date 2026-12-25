import { Layers, Pencil, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

const ACTION_WIDTH = 78;
const REVEAL_WIDTH = ACTION_WIDTH * 2;
const LOCK_THRESHOLD = 10;
const OPEN_THRESHOLD = 46;
const FULL_DELETE_RATIO = 0.56;
const COLLAPSE_MS = 220;

interface SwipeableTransactionRowProps {
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
  onTap: () => void;
  onDelete: () => void;
  canDeferToMsi?: boolean;
  onDeferToMsi?: () => void;
  ariaLabel: string;
  children: ReactNode;
}

type GestureMode = 'idle' | 'undecided' | 'horizontal' | 'vertical';

export function SwipeableTransactionRow({
  open,
  onOpen,
  onClose,
  onTap,
  onDelete,
  canDeferToMsi = false,
  onDeferToMsi,
  ariaLabel,
  children,
}: SwipeableTransactionRowProps) {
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

  useEffect(() => {
    if (!open && gesture.current.mode !== 'horizontal') {
      setOffset(0);
      gesture.current.offset = 0;
    }
  }, [open]);

  const commitDelete = () => {
    const el = wrapperRef.current;
    const width = el?.offsetWidth ?? 360;
    const height = el?.offsetHeight ?? 68;
    setDragging(false);
    setOffset(-width);
    setRemoving({ height });
    timers.current.push(
      window.setTimeout(() => setCollapsed(true), 160),
      window.setTimeout(() => onDelete(), 160 + COLLAPSE_MS)
    );
  };

  const handlePrimaryAction = () => {
    setOffset(0);
    onClose();
    if (canDeferToMsi && onDeferToMsi) {
      onDeferToMsi();
    } else {
      onTap();
    }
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

  const showActions = offset !== 0 || dragging;
  const slideTransition = dragging ? 'none' : 'transform 250ms cubic-bezier(0.22, 1, 0.36, 1)';

  return (
    <div
      ref={wrapperRef}
      className="relative overflow-hidden"
      style={{
        height: removing ? (collapsed ? 0 : removing.height) : undefined,
        opacity: collapsed ? 0 : 1,
        transition: removing
          ? `height ${COLLAPSE_MS}ms ease, opacity ${COLLAPSE_MS}ms ease`
          : undefined,
      }}
      data-swipe-card
    >
      {/* Dual iOS Swipe Actions revealed behind the row */}
      <div
        className="absolute inset-0 flex items-stretch justify-end"
        style={{
          backgroundColor: '#DC2626',
          opacity: showActions ? 1 : 0,
          transition: showActions ? 'none' : 'opacity 0s linear 260ms',
        }}
        aria-hidden={!open}
      >
        <button
          type="button"
          onClick={handlePrimaryAction}
          tabIndex={open ? 0 : -1}
          aria-label={
            canDeferToMsi && onDeferToMsi
              ? `Diferir a MSI ${ariaLabel}`
              : `Editar movimiento ${ariaLabel}`
          }
          className="h-full min-h-[44px] flex flex-col items-center justify-center gap-1 text-white text-[11px] font-semibold cursor-pointer px-1 text-center leading-tight"
          style={{
            width: ACTION_WIDTH,
            backgroundColor: 'var(--accent)',
          }}
        >
          {canDeferToMsi && onDeferToMsi ? (
            <>
              <Layers size={17} strokeWidth={2.2} />
              <span>Diferir MSI</span>
            </>
          ) : (
            <>
              <Pencil size={17} strokeWidth={2.2} />
              <span>Editar</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={commitDelete}
          tabIndex={open ? 0 : -1}
          aria-label={`Eliminar movimiento ${ariaLabel}`}
          className="h-full min-h-[44px] flex flex-col items-center justify-center gap-1 text-white text-[11px] font-semibold cursor-pointer px-1 text-center leading-tight"
          style={{
            width: ACTION_WIDTH,
            backgroundColor: '#DC2626',
          }}
        >
          <Trash2 size={17} strokeWidth={2.2} />
          <span>Eliminar</span>
        </button>
      </div>

      {/* Foreground interactive row */}
      <div
        role="button"
        tabIndex={0}
        aria-label={`Editar movimiento ${ariaLabel}`}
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
          backgroundColor: 'var(--bg-surface)',
          touchAction: 'pan-y',
          transform: `translateX(${offset}px)`,
          transition: slideTransition,
          willChange: dragging ? 'transform' : undefined,
        }}
      >
        {children}
      </div>
    </div>
  );
}
