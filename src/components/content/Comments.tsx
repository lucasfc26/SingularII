import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Heart, MessageSquare, Pencil, Pin, PinOff, Reply, ThumbsUp, Trash2 } from 'lucide-react';
import type { CommentItem, CommentTarget, ReactionKind } from '@/types';
import { commentsService } from '@/services/platform';
import { useQuery } from '@/hooks/useQuery';
import { useAuth } from '@/contexts/AuthContext';
import { useConfirm } from '@/contexts/ConfirmContext';
import { useToast } from '@/contexts/ToastContext';
import { Avatar } from '@/components/ui/Misc';
import { Button } from '@/components/ui/Button';
import { Textarea } from '@/components/ui/Form';
import { relativeTime, formatDate } from '@/utils/format';
import { cn } from '@/utils/cn';
import { smoothScrollTo } from '@/utils/scroll';
import { personTo } from '@/utils/people';

const MAX = 2000;

/**
 * Comments of an article, news item or event: threads with one level of replies,
 * heart and thumbs-up. Shown only when comments are on in Configurações and on the
 * item itself; earlier comments stay readable.
 */
export function Comments({ type, id, compact, chat }: { type: CommentTarget; id: string; compact?: boolean; /** live-room chat: "Chat" labels, refreshes every 5 s, always shown */ chat?: boolean }) {
  const { user } = useAuth();
  const { pathname, hash } = useLocation();
  const toast = useToast();
  const confirm = useConfirm();
  const { data, loading, refetch } = useQuery(() => commentsService.list(type, id), [type, id, user?.id], ['comments', 'settings']);
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);

  // the chat refreshes itself while the tab is visible
  useEffect(() => {
    if (!chat) return;
    const t = window.setInterval(() => document.visibilityState === 'visible' && refetch(), 5000);
    return () => window.clearInterval(t);
  }, [chat, refetch]);

  // notification links end in #comentario-<id>: scroll to it once loaded and highlight it
  // (waits for the page transition, which scrolls to the top, to finish first)
  const flashed = useRef<string | null>(null);
  useEffect(() => {
    if (!data || !hash.startsWith('#comentario-') || flashed.current === hash) return;
    if (!document.getElementById(hash.slice(1))) return;
    let stop = () => {};
    let off = 0;
    const go = window.setTimeout(() => {
      const el = document.getElementById(hash.slice(1));
      if (!el) return;
      flashed.current = hash;
      stop = smoothScrollTo(Math.max(0, el.getBoundingClientRect().top + window.scrollY - window.innerHeight / 3), 900);
      el.classList.add('comment-flash');
      off = window.setTimeout(() => el.classList.remove('comment-flash'), 3000);
    }, 500);
    return () => { window.clearTimeout(go); window.clearTimeout(off); stop(); };
  }, [data, hash]);

  if (loading || !data) return null;
  if (!chat && !data.enabled && data.items.length === 0) return null;
  const total = data.total ?? data.items.length;

  const remove = async (commentId: string) => {
    if (!(await confirm({ title: 'Excluir comentário?', description: 'As respostas a ele também serão excluídas. Esta ação não pode ser desfeita.', confirmLabel: 'Excluir' }))) return;
    try {
      await commentsService.remove(commentId);
      refetch();
      toast({ title: 'Comentário excluído', variant: 'info' });
    } catch (err) {
      toast({ title: 'Não foi possível excluir', description: (err as Error).message, variant: 'error' });
    }
  };

  const pin = async (c: CommentItem) => {
    try {
      await commentsService.pin(c.id, !c.pinned);
      refetch();
      toast({ title: c.pinned ? 'Comentário desafixado' : 'Comentário fixado no topo', variant: 'info' });
    } catch (err) {
      toast({ title: 'Não foi possível fixar', description: (err as Error).message, variant: 'error' });
    }
  };

  const item = (c: CommentItem, threadId: string, reply = false) => (
    <li key={c.id} id={`comentario-${c.id}`} className={cn('flex scroll-mt-28 gap-3 rounded-xl transition-colors duration-700', reply && 'mt-4', c.pinned && !reply && 'border border-warning/40 bg-warning/[0.07] p-3 shadow-[0_0_0_1px_color-mix(in_oklab,var(--warning)_12%,transparent)]')}>
      {personTo(c.user) ? (
        <Link to={personTo(c.user)!} className="shrink-0 self-start rounded-full" aria-label={`Perfil de ${c.user.name}`}><Avatar name={c.user.name} hue={c.user.hue} src={c.user.avatar} size={reply ? 28 : 36} /></Link>
      ) : <Avatar name={c.user.name} hue={c.user.hue} src={c.user.avatar} size={reply ? 28 : 36} />}
      <div className="min-w-0 flex-1">
        {c.pinned && !reply && (
          <p className="mb-1 inline-flex items-center gap-1 font-mono text-[10px] font-semibold tracking-widest text-warning uppercase"><Pin className="size-3 fill-current" /> Fixado pela organização</p>
        )}
        <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
          {personTo(c.user) ? <Link to={personTo(c.user)!} className="font-medium hover:text-primary hover:underline">{c.user.name}</Link> : <span className="font-medium">{c.user.name}</span>}
          <time dateTime={c.createdAt} title={formatDate(c.createdAt)} className="font-mono text-[11px] text-muted">{relativeTime(c.createdAt)}</time>
          {c.editedAt && <span className="font-mono text-[11px] text-muted italic" title={`Editado ${relativeTime(c.editedAt)}`}>(editado)</span>}
        </p>
        {editing === c.id ? (
          <EditForm comment={c} onDone={() => { setEditing(null); refetch(); }} onCancel={() => setEditing(null)} />
        ) : (
          <p className="mt-1 text-[15px] leading-relaxed whitespace-pre-line text-fg/90 [overflow-wrap:anywhere]">{c.body}</p>
        )}
        <div className="mt-1.5 flex flex-wrap items-center gap-1 text-xs text-muted">
          <Reactions comment={c} enabled={data.enabled} signedIn={!!user} />
          {data.enabled && user && (
            <button type="button" onClick={() => setReplyTo(replyTo === c.id ? null : c.id)} className="inline-flex items-center gap-1 rounded-md px-2 py-1 transition hover:bg-fg/5 hover:text-fg" aria-expanded={replyTo === c.id}>
              <Reply className="size-3.5" /> Responder
            </button>
          )}
          {c.canEdit && editing !== c.id && (
            <button type="button" onClick={() => setEditing(c.id)} className="inline-flex items-center gap-1 rounded-md px-2 py-1 transition hover:bg-fg/5 hover:text-fg" aria-label="Editar comentário">
              <Pencil className="size-3.5" /> Editar
            </button>
          )}
          {data.canPin && !reply && (
            <button type="button" onClick={() => pin(c)} className={cn('inline-flex items-center gap-1 rounded-md px-2 py-1 transition hover:bg-warning/10 hover:text-warning', c.pinned && 'text-warning')} aria-pressed={!!c.pinned}>
              {c.pinned ? <><PinOff className="size-3.5" /> Desafixar</> : <><Pin className="size-3.5" /> Fixar</>}
            </button>
          )}
          {c.canDelete && (
            <button type="button" onClick={() => remove(c.id)} className="inline-flex items-center gap-1 rounded-md px-2 py-1 transition hover:bg-danger/10 hover:text-danger" aria-label="Excluir comentário">
              <Trash2 className="size-3.5" />
            </button>
          )}
        </div>
        {replyTo === c.id && (
          <Composer
            type={type} id={id} replyTo={c.id} autoFocus chat={chat}
            placeholder={`Responder a ${c.user.name.split(' ')[0]}…`}
            initial={reply ? `@${c.user.name.split(' ')[0]} ` : ''}
            onDone={() => { setReplyTo(null); refetch(); }}
            onCancel={() => setReplyTo(null)}
          />
        )}
        {!reply && !!c.replies?.length && (
          <ul className="mt-1 border-l border-line pl-4" aria-label={`Respostas a ${c.user.name}`}>
            {c.replies.map((r) => item(r, threadId, true))}
          </ul>
        )}
      </div>
    </li>
  );

  return (
    <section className={cn('border-t border-line', compact ? 'mt-0 border-t-0 pt-0' : 'mt-14 pt-10')} aria-labelledby={`comentarios-${id}`}>
      <h2 id={`comentarios-${id}`} className={cn('mb-6 flex items-center gap-2 font-display font-semibold', compact ? 'text-lg' : 'text-2xl')}>
        <MessageSquare className="size-5 text-accent" /> {chat ? 'Chat' : 'Comentários'} <span className="font-mono text-sm text-muted">({total})</span>
        {chat && (data.enabled
          ? <span className="ml-auto inline-flex items-center gap-1.5 rounded-md bg-success/15 px-2 py-0.5 font-mono text-[10px] tracking-widest text-success uppercase"><span className="size-1.5 animate-pulse rounded-full bg-success" /> Aberto</span>
          : <span className="ml-auto rounded-md border border-line px-2 py-0.5 font-mono text-[10px] tracking-widest text-muted uppercase">Fechado</span>)}
      </h2>

      {data.enabled ? (
        user ? (
          <div className="panel mb-8 p-4">
            <div className="flex gap-3">
              <Avatar name={user.name} hue={user.hue} src={user.avatar} size={36} />
              <Composer type={type} id={id} chat={chat} placeholder={chat ? 'Escreva uma mensagem…' : 'Escreva um comentário respeitoso…'} onDone={refetch} />
            </div>
          </div>
        ) : (
          <p className="panel mb-8 p-4 text-sm text-muted">
            <Link to="/login" state={{ from: pathname }} className="text-primary hover:underline">Entre na sua conta</Link> {chat ? 'para participar do chat.' : 'para comentar, responder e reagir.'}
          </p>
        )
      ) : (
        <p className="mb-8 text-sm text-muted">{chat ? 'O chat abre quando a organização ou os palestrantes liberarem.' : 'Os comentários estão fechados.'}</p>
      )}

      {data.items.length === 0 ? (
        <p className="text-sm text-muted">{chat ? (data.enabled ? 'Nenhuma mensagem ainda. Mande a primeira!' : '') : 'Seja a primeira pessoa a comentar.'}</p>
      ) : (
        <ul className="space-y-6">{data.items.map((c) => item(c, c.id))}</ul>
      )}
    </section>
  );
}

function Composer({ type, id, replyTo, placeholder, initial = '', autoFocus, onDone, onCancel, chat }: {
  type: CommentTarget; id: string; replyTo?: string; placeholder: string; initial?: string; autoFocus?: boolean; onDone: () => void; onCancel?: () => void; chat?: boolean;
}) {
  const [body, setBody] = useState(initial);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fieldId = `comentario-campo-${replyTo ?? id}`;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (body.trim().length < 2) return setError('Escreva um comentário.');
    setSending(true);
    try {
      await commentsService.create(type, id, body, replyTo);
      setBody('');
      onDone();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSending(false);
    }
  };

  return (
    <form onSubmit={submit} className={cn('min-w-0 flex-1', replyTo && 'mt-3')} noValidate>
      <label htmlFor={fieldId} className="sr-only">{replyTo ? 'Sua resposta' : 'Seu comentário'}</label>
      <Textarea id={fieldId} rows={replyTo ? 2 : 3} maxLength={MAX} value={body} invalid={!!error} autoFocus={autoFocus}
        onChange={(e) => { setBody(e.target.value); setError(null); }}
        onKeyDown={(e) => { if (e.key === 'Escape' && onCancel) onCancel(); }}
        placeholder={placeholder} />
      <div className="mt-2 flex items-center justify-between gap-3">
        <span className="text-xs text-muted">{error ? <span className="text-danger" role="alert">{error}</span> : `${body.length}/${MAX}`}</span>
        <div className="flex gap-2">
          {onCancel && <Button type="button" size="sm" variant="ghost" onClick={onCancel}>Cancelar</Button>}
          <Button type="submit" size="sm" loading={sending}>{replyTo ? 'Responder' : chat ? 'Enviar' : 'Comentar'}</Button>
        </div>
      </div>
    </form>
  );
}

/** Inline edit of one's own comment. */
function EditForm({ comment, onDone, onCancel }: { comment: CommentItem; onDone: () => void; onCancel: () => void }) {
  const [body, setBody] = useState(comment.body);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fieldId = `comentario-editar-${comment.id}`;
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (body.trim().length < 2) return setError('Escreva um comentário.');
    setSaving(true);
    try {
      await commentsService.edit(comment.id, body);
      onDone();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };
  return (
    <form onSubmit={submit} className="mt-2" noValidate>
      <label htmlFor={fieldId} className="sr-only">Editar comentário</label>
      <Textarea id={fieldId} rows={3} maxLength={MAX} value={body} invalid={!!error} autoFocus
        onChange={(e) => { setBody(e.target.value); setError(null); }}
        onKeyDown={(e) => { if (e.key === 'Escape') onCancel(); }} />
      <div className="mt-2 flex items-center justify-between gap-3">
        <span className="text-xs text-muted">{error ? <span className="text-danger" role="alert">{error}</span> : `${body.length}/${MAX}`}</span>
        <div className="flex gap-2">
          <Button type="button" size="sm" variant="ghost" onClick={onCancel}>Cancelar</Button>
          <Button type="submit" size="sm" loading={saving}>Salvar</Button>
        </div>
      </div>
    </form>
  );
}

/** Heart and thumbs-up, updated right away and confirmed by the server. */
function Reactions({ comment, enabled, signedIn }: { comment: CommentItem; enabled: boolean; signedIn: boolean }) {
  const toast = useToast();
  const [state, setState] = useState({ reactions: comment.reactions ?? { heart: 0, like: 0 }, mine: comment.mine ?? [] });
  const [busy, setBusy] = useState(false);
  useEffect(() => setState({ reactions: comment.reactions ?? { heart: 0, like: 0 }, mine: comment.mine ?? [] }), [comment.reactions, comment.mine]);

  const toggle = async (kind: ReactionKind) => {
    if (!signedIn) return toast({ title: 'Entre na sua conta para reagir', variant: 'info' });
    if (!enabled || busy) return;
    const had = state.mine.includes(kind);
    const prev = state;
    setState({ reactions: { ...state.reactions, [kind]: state.reactions[kind] + (had ? -1 : 1) }, mine: had ? state.mine.filter((k) => k !== kind) : [...state.mine, kind] });
    setBusy(true);
    try {
      setState(await commentsService.react(comment.id, kind));
    } catch (err) {
      setState(prev);
      toast({ title: 'Não foi possível reagir', description: (err as Error).message, variant: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const btn = (kind: ReactionKind, Icon: typeof Heart, label: string, on: string) => {
    const active = state.mine.includes(kind);
    const count = state.reactions[kind];
    if (!enabled && count === 0) return null;
    return (
      <button type="button" onClick={() => toggle(kind)} disabled={!enabled} aria-pressed={active} aria-label={`${label} (${count})`}
        className={cn('inline-flex items-center gap-1 rounded-md px-2 py-1 transition enabled:hover:bg-fg/5', active ? on : 'enabled:hover:text-fg')}>
        <Icon className={cn('size-3.5 transition-transform', active && 'scale-110 fill-current')} />
        {count > 0 && <span className="font-mono tabular-nums">{count}</span>}
      </button>
    );
  };
  return (
    <>
      {btn('heart', Heart, 'Curtir', 'text-rose-500')}
      {btn('like', ThumbsUp, 'Gostei', 'text-primary')}
    </>
  );
}
