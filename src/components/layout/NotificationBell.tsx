import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Bell, CheckCheck, MessageSquareReply, X } from 'lucide-react';
import type { AppNotification } from '@/types';
import { notificationsService } from '@/services/community';
import { CHANGE_EVENT } from '@/services/store';
import { useAuth } from '@/contexts/AuthContext';
import { useClickOutside } from '@/hooks/dom';
import { relativeTime } from '@/utils/format';
import { cn } from '@/utils/cn';

const POLL_MS = 60_000;

/** Bell with the signed-in person's notifications (e.g. replies to their comments). */
export function NotificationBell({ className }: { className?: string }) {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<AppNotification[]>([]);
  const [unread, setUnread] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  useClickOutside(ref, () => setOpen(false), open);

  const load = useCallback(async () => {
    if (!user) return;
    try {
      const r = await notificationsService.list();
      setItems(r.items);
      setUnread(r.unread);
    } catch {
      /* offline or session ended: keep what we have */
    }
  }, [user]);

  // first load, then every minute while the tab is visible, and right after any change here
  useEffect(() => {
    if (!user) return;
    load();
    const tick = () => document.visibilityState === 'visible' && load();
    const timer = window.setInterval(tick, POLL_MS);
    const onChange = (e: Event) => {
      const c = (e as CustomEvent<string>).detail;
      if (!c || c === 'notifications' || c === 'comments') load();
    };
    window.addEventListener(CHANGE_EVENT, onChange);
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener(CHANGE_EVENT, onChange);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [user, load]);

  if (!user) return null;

  const markAll = async () => {
    setItems((xs) => xs.map((n) => ({ ...n, readAt: n.readAt ?? new Date().toISOString() })));
    setUnread(0);
    await notificationsService.markRead().catch(() => load());
  };
  const openOne = (n: AppNotification) => {
    setOpen(false);
    if (!n.readAt) {
      setItems((xs) => xs.map((x) => (x.id === n.id ? { ...x, readAt: new Date().toISOString() } : x)));
      setUnread((u) => Math.max(0, u - 1));
      notificationsService.markRead([n.id]).catch(() => load());
    }
  };
  const dismiss = async (n: AppNotification) => {
    setItems((xs) => xs.filter((x) => x.id !== n.id));
    if (!n.readAt) setUnread((u) => Math.max(0, u - 1));
    await notificationsService.remove(n.id).catch(() => load());
  };

  return (
    <div ref={ref} className={cn('relative', className)}>
      <button
        type="button"
        onClick={() => { setOpen((o) => !o); if (!open) load(); }}
        className="relative grid size-9 place-items-center rounded-full text-muted transition hover:bg-fg/[0.07] hover:text-fg"
        aria-label={unread ? `Notificações (${unread} não lidas)` : 'Notificações'}
        aria-expanded={open}
        aria-haspopup="dialog"
      >
        <Bell className={cn('size-[17px]', unread > 0 && 'text-fg')} />
        {unread > 0 && (
          <span className="absolute top-1 right-1 grid min-w-4 place-items-center rounded-full bg-danger px-1 font-mono text-[9px] leading-4 font-semibold text-white ring-2 ring-bg">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            role="dialog"
            aria-label="Notificações"
            initial={{ opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.98 }}
            transition={{ duration: 0.16 }}
            className="fixed inset-x-3 top-[72px] z-[95] origin-top-right overflow-hidden rounded-2xl border border-line bg-surface shadow-2xl sm:absolute sm:inset-x-auto sm:top-full sm:right-0 sm:mt-2 sm:w-96"
          >
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <p className="font-display text-sm font-semibold">Notificações</p>
              {unread > 0 && (
                <button type="button" onClick={markAll} className="inline-flex items-center gap-1 text-xs text-primary hover:underline">
                  <CheckCheck className="size-3.5" /> Marcar todas como lidas
                </button>
              )}
            </div>
            {items.length === 0 ? (
              <div className="px-6 py-10 text-center">
                <Bell className="mx-auto mb-3 size-6 text-muted" />
                <p className="text-sm text-muted">Nada por aqui ainda. Quando alguém responder a um comentário seu, você verá aqui.</p>
              </div>
            ) : (
              <ul className="max-h-[60dvh] divide-y divide-line overflow-y-auto">
                {items.map((n) => (
                  <li key={n.id} className={cn('group relative', !n.readAt && 'bg-primary/[0.06]')}>
                    <Link to={n.link || '#'} onClick={() => openOne(n)} className="flex gap-3 px-4 py-3 pr-10 transition hover:bg-fg/[0.04]">
                      <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-full bg-accent/15 text-accent"><MessageSquareReply className="size-4" /></span>
                      <span className="min-w-0">
                        <span className={cn('block text-sm', !n.readAt && 'font-medium')}>{n.title}</span>
                        {n.body && <span className="mt-0.5 line-clamp-2 block text-xs text-muted">{n.body}</span>}
                        <span className="mt-1 block font-mono text-[10px] text-muted">{relativeTime(n.createdAt)}</span>
                      </span>
                      {!n.readAt && <span className="absolute top-4 right-4 size-2 rounded-full bg-primary" aria-label="Não lida" />}
                    </Link>
                    <button type="button" onClick={() => dismiss(n)} className="absolute right-2 bottom-2 rounded-md p-1 text-muted opacity-0 transition group-hover:opacity-100 hover:text-danger focus:opacity-100" aria-label="Remover notificação">
                      <X className="size-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
