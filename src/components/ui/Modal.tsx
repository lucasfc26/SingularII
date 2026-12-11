import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { SquareArrowOutUpRight, X } from 'lucide-react';
import { useLockBody } from '@/hooks/dom';
import { cn } from '@/utils/cn';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl' | 'full';
  side?: boolean; // drawer from the right
  bare?: boolean;
  className?: string;
  labelledBy?: string;
  /** Shows a button beside the close button that moves the content to its own page. */
  onExpand?: () => void;
  expandLabel?: string;
}

const sizes = { sm: 'max-w-md', md: 'max-w-lg', lg: 'max-w-2xl', xl: 'max-w-4xl', full: 'max-w-6xl' };

export function Modal({ open, onClose, title, description, children, footer, size = 'md', side, bare, className, onExpand, expandLabel = 'Abrir em página própria' }: ModalProps) {
  useLockBody(open);
  const panel = useRef<HTMLDivElement>(null);
  const lastFocus = useRef<HTMLElement | null>(null);
  // Callers usually pass an inline `onClose={() => …}`, a new function on every
  // render. Keeping it in a ref lets the effect below run only when `open`
  // changes; otherwise each keystroke in the form re-ran it and the initial
  // autofocus pulled the caret back to the first field.
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    lastFocus.current = document.activeElement as HTMLElement;
    const t = setTimeout(() => {
      // Only autofocus if the user has not already focused something inside.
      if (panel.current?.contains(document.activeElement)) return;
      const el = panel.current?.querySelector<HTMLElement>('[autofocus], input, textarea, select, button:not([data-close])');
      (el ?? panel.current)?.focus();
    }, 60);
    const onKey = (e: KeyboardEvent) => {
      // with dialogs stacked (preview or media library over a side panel), only
      // the topmost one reacts; portals are appended in opening order
      const dialogs = document.querySelectorAll('[role="dialog"]');
      if (dialogs[dialogs.length - 1] !== panel.current) return;
      if (e.key === 'Escape') onCloseRef.current();
      if (e.key === 'Tab' && panel.current) {
        const f = [...panel.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input, textarea, select, [tabindex]:not([tabindex="-1"])')];
        if (!f.length) return;
        const first = f[0]!;
        const last = f[f.length - 1]!;
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      clearTimeout(t);
      window.removeEventListener('keydown', onKey);
      lastFocus.current?.focus?.();
    };
  }, [open]);

  return createPortal(
    <AnimatePresence>
      {open && (
        <div className={cn('fixed inset-0 z-[120] flex', side ? 'justify-end' : 'items-end justify-center p-0 sm:items-center sm:p-6')}>
          {/* No backdrop-filter here: a full-screen blur is redrawn on every frame and, without
              GPU acceleration, dropped scrolling and typing in side panels to ~12 fps. */}
          <motion.div
            className="absolute inset-0 bg-[#02030a]/75"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            aria-hidden
          />
          <motion.div
            ref={panel}
            role="dialog"
            aria-modal="true"
            tabIndex={-1}
            initial={side ? { x: '100%' } : { opacity: 0, y: 24, scale: 0.98 }}
            animate={side ? { x: 0 } : { opacity: 1, y: 0, scale: 1 }}
            exit={side ? { x: '100%' } : { opacity: 0, y: 16, scale: 0.98 }}
            transition={{ type: 'spring', stiffness: 380, damping: 36 }}
            className={cn(
              'relative z-10 flex w-full flex-col overflow-hidden outline-none',
              bare ? '' : 'border border-line bg-surface shadow-2xl',
              side ? 'h-full max-w-xl' : cn(sizes[size], 'max-h-[92dvh] rounded-t-2xl sm:rounded-2xl'),
              className,
            )}
          >
            {(title || !bare) && !bare && (
              <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4 sm:px-6">
                <div className="min-w-0">
                  {title && <h2 className="font-display text-lg font-semibold text-fg">{title}</h2>}
                  {description && <p className="mt-1 text-sm text-muted">{description}</p>}
                </div>
                <div className="-mr-1 flex shrink-0 items-center gap-1">
                  {onExpand && (
                    <button data-close type="button" onClick={onExpand} className="rounded-lg p-1.5 text-muted transition hover:bg-fg/5 hover:text-fg" aria-label={expandLabel} title={expandLabel}>
                      <SquareArrowOutUpRight className="size-[18px]" />
                    </button>
                  )}
                  <button data-close type="button" onClick={onClose} className="rounded-lg p-1.5 text-muted transition hover:bg-fg/5 hover:text-fg" aria-label="Fechar">
                    <X className="size-5" />
                  </button>
                </div>
              </div>
            )}
            <div className={cn('flex-1 overflow-y-auto', !bare && 'px-5 py-5 sm:px-6')}>{children}</div>
            {footer && <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line bg-bg-2/40 px-5 py-3.5 sm:px-6">{footer}</div>}
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
