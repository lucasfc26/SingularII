import { ExternalLink, Megaphone, Users } from 'lucide-react';
import type { CommitteePerson, CommitteeRole, EventUpdate } from '@/types';
import { Link } from 'react-router-dom';
import { Avatar } from '@/components/ui/Misc';
import { personTo } from '@/utils/people';
import { formatDate, relativeTime } from '@/utils/format';

export const COMMITTEE_ROLE_LABEL: Record<CommitteeRole, string> = {
  coordinator: 'Coordenador(a)',
  vice: 'Vice-coordenador(a)',
  member: 'Comissão',
};

/** News, notices and links posted by the organizers, newest first. */
export function EventUpdates({ updates }: { updates?: EventUpdate[] }) {
  if (!updates?.length) return null;
  const list = [...updates].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return (
    <section aria-labelledby="avisos">
      <h2 id="avisos" className="mb-5 flex items-center gap-2 font-display text-2xl font-semibold"><Megaphone className="size-5 text-accent" /> Avisos e novidades</h2>
      <ul className="space-y-3">
        {list.map((u) => (
          <li key={u.id} className="panel p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <h3 className="font-display text-lg font-medium">{u.title}</h3>
              <time dateTime={u.createdAt} title={formatDate(u.createdAt)} className="font-mono text-[11px] text-muted">{relativeTime(u.createdAt)}</time>
            </div>
            {u.body && <p className="mt-2 text-[15px] leading-relaxed whitespace-pre-line text-fg/85 [overflow-wrap:anywhere]">{u.body}</p>}
            {u.url && (
              <a href={u.url} target={u.url.startsWith('/') ? undefined : '_blank'} rel="noopener noreferrer" className="mt-3 inline-flex items-center gap-1.5 text-sm text-primary hover:underline">
                {u.linkLabel || 'Abrir link'} <ExternalLink className="size-3.5" />
              </a>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Organizing committee: coordination first, then the members. */
export function CommitteeSection({ committee }: { committee: CommitteePerson[] }) {
  if (!committee.length) return null;
  const order: CommitteeRole[] = ['coordinator', 'vice', 'member'];
  const people = [...committee].sort((a, b) => order.indexOf(a.role) - order.indexOf(b.role) || a.name.localeCompare(b.name, 'pt-BR'));
  const lead = people.filter((p) => p.role !== 'member');
  const members = people.filter((p) => p.role === 'member');
  const card = (p: CommitteePerson, big: boolean) => (
    <li key={p.id}>
      {(() => {
        const body = (
          <>
            <Avatar name={p.name} hue={p.hue} src={p.avatar} size={big ? 64 : 44} />
            <div className="min-w-0">
              <p className="truncate font-medium">{p.name}</p>
              <p className="text-sm text-muted">{COMMITTEE_ROLE_LABEL[p.role]}</p>
            </div>
          </>
        );
        const to = personTo(p);
        return to ? <Link to={to} className="panel flex h-full items-center gap-4 p-4 transition hover:border-line-strong">{body}</Link> : <div className="panel flex h-full items-center gap-4 p-4">{body}</div>;
      })()}
    </li>
  );
  return (
    <section aria-labelledby="comissao">
      <h2 id="comissao" className="mb-6 flex items-center gap-2 font-display text-2xl font-semibold"><Users className="size-5 text-accent" /> Comissão organizadora</h2>
      {lead.length > 0 && <ul className="grid gap-4 sm:grid-cols-2">{lead.map((p) => card(p, true))}</ul>}
      {members.length > 0 && (
        <>
          {lead.length > 0 && <p className="mt-6 mb-3 text-xs font-medium tracking-wide text-muted uppercase">Comissão</p>}
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{members.map((p) => card(p, false))}</ul>
        </>
      )}
    </section>
  );
}
