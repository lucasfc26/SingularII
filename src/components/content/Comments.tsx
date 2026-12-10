import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { MessageSquare, Trash2 } from 'lucide-react';
import type { CommentTarget } from '@/types';
import { commentsService } from '@/services/platform';
import { useQuery } from '@/hooks/useQuery';
import { useAuth } from '@/contexts/AuthContext';
import { useConfirm } from '@/contexts/ConfirmContext';
import { useToast } from '@/contexts/ToastContext';
import { Avatar } from '@/components/ui/Misc';
import { Button } from '@/components/ui/Button';
import { Textarea } from '@/components/ui/Form';
import { relativeTime, formatDate } from '@/utils/format';

const MAX = 2000;

/**
 * Comments of an article, news item or event. Shown only when comments are on
 * in Configurações and on the item itself; earlier comments stay readable.
 */
export function Comments({ type, id }: { type: CommentTarget; id: string }) {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const toast = useToast();
  const confirm = useConfirm();
  const { data, loading, refetch } = useQuery(() => commentsService.list(type, id), [type, id], ['comments', 'settings']);
  const [body, setBody] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (loading || !data) return null;
  // nothing to show: comments off and no earlier comments
  if (!data.enabled && data.items.length === 0) return null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (body.trim().length < 2) return setError('Escreva um comentário.');
    setSending(true);
    try {
      await commentsService.create(type, id, body);
      setBody('');
      refetch();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSending(false);
    }
  };

  const remove = async (commentId: string) => {
    if (!(await confirm({ title: 'Excluir comentário?', description: 'Esta ação não pode ser desfeita.', confirmLabel: 'Excluir' }))) return;
    try {
      await commentsService.remove(commentId);
      refetch();
      toast({ title: 'Comentário excluído', variant: 'info' });
    } catch (err) {
      toast({ title: 'Não foi possível excluir', description: (err as Error).message, variant: 'error' });
    }
  };

  return (
    <section className="mt-14 border-t border-line pt-10" aria-labelledby={`comentarios-${id}`}>
      <h2 id={`comentarios-${id}`} className="mb-6 flex items-center gap-2 font-display text-2xl font-semibold">
        <MessageSquare className="size-5 text-accent" /> Comentários <span className="font-mono text-sm text-muted">({data.items.length})</span>
      </h2>

      {data.enabled ? (
        user ? (
          <form onSubmit={submit} className="panel mb-8 p-4" noValidate>
            <div className="flex gap-3">
              <Avatar name={user.name} hue={user.hue} src={user.avatar} size={36} />
              <div className="min-w-0 flex-1">
                <label htmlFor={`novo-comentario-${id}`} className="sr-only">Seu comentário</label>
                <Textarea id={`novo-comentario-${id}`} rows={3} maxLength={MAX} value={body} invalid={!!error} onChange={(e) => { setBody(e.target.value); setError(null); }} placeholder="Escreva um comentário respeitoso…" />
                <div className="mt-2 flex items-center justify-between gap-3">
                  <span className="text-xs text-muted">{error ? <span className="text-danger" role="alert">{error}</span> : `${body.length}/${MAX}`}</span>
                  <Button type="submit" size="sm" loading={sending}>Comentar</Button>
                </div>
              </div>
            </div>
          </form>
        ) : (
          <p className="panel mb-8 p-4 text-sm text-muted">
            <Link to="/login" state={{ from: pathname }} className="text-primary hover:underline">Entre na sua conta</Link> para comentar.
          </p>
        )
      ) : (
        <p className="mb-8 text-sm text-muted">Os comentários estão fechados.</p>
      )}

      {data.items.length === 0 ? (
        <p className="text-sm text-muted">Seja a primeira pessoa a comentar.</p>
      ) : (
        <ul className="space-y-5">
          {data.items.map((c) => (
            <li key={c.id} className="flex gap-3">
              <Avatar name={c.user.name} hue={c.user.hue} src={c.user.avatar} size={36} />
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
                  <span className="font-medium">{c.user.name}</span>
                  <time dateTime={c.createdAt} title={formatDate(c.createdAt)} className="font-mono text-[11px] text-muted">{relativeTime(c.createdAt)}</time>
                </p>
                <p className="mt-1 text-[15px] leading-relaxed whitespace-pre-line text-fg/90 [overflow-wrap:anywhere]">{c.body}</p>
              </div>
              {c.canDelete && (
                <button onClick={() => remove(c.id)} className="self-start rounded-md p-1.5 text-muted hover:text-danger" aria-label="Excluir comentário"><Trash2 className="size-4" /></button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
