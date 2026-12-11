import { useEffect } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Building2, CalendarDays, ExternalLink, Mail, MapPin, Mic, Newspaper, PenLine, ShieldCheck } from 'lucide-react';
import { peopleService, profilesService } from '@/services';
import { useQuery } from '@/hooks/useQuery';
import { useDocumentTitle } from '@/hooks/dom';
import { Avatar } from '@/components/ui/Misc';
import { ArticleCard, EventCard, NewsCard } from '@/components/content/Cards';
import { ErrorState, Skeleton } from '@/components/ui/States';
import { formatDateLong } from '@/utils/format';
import { personTo } from '@/utils/people';
import NotFound from './NotFound';

/**
 * Public profile of an account: /perfil/lucasfrota#A4B7. The 4 hex digits after #
 * identify the person (several people may share a name); without them, a shared
 * name shows the choices.
 */
export default function PersonProfile() {
  const { handle = '' } = useParams();
  const { hash, pathname } = useLocation();
  const navigate = useNavigate();
  const tag = /^#[0-9a-f]{4}$/i.test(hash) ? hash.slice(1).toUpperCase() : undefined;
  const { data, loading, error, refetch } = useQuery(() => peopleService.get(handle, tag), [handle, tag], ['users']);
  const person = data && 'person' in data ? data.person : undefined;
  const content = useQuery(() => (person ? profilesService.content(person.id) : Promise.resolve(null)), [person?.id], ['articles', 'news', 'events']);
  useDocumentTitle(person?.name ?? 'Perfil');

  // the link follows the current name (old links keep working through the tag).
  // Only while this page is the one on screen: during the exit animation the old page
  // still renders with the NEW location, and redirecting then would trap the visitor here.
  const onProfileRoute = pathname.startsWith('/perfil/') && decodeURIComponent(pathname.slice('/perfil/'.length)) === handle;
  useEffect(() => {
    if (onProfileRoute && person && (person.handle !== handle || person.tag !== tag)) navigate({ pathname: `/perfil/${person.handle}`, hash: `#${person.tag}` }, { replace: true });
  }, [onProfileRoute, person?.handle, person?.tag, handle, tag]);

  if (loading && !data) return <div className="shell pt-40"><Skeleton className="h-56" /></div>;
  if (error && (error as { status?: number }).status === 404) return <NotFound />;
  if (error || !data) return <div className="shell pt-40"><ErrorState message={error?.message} onRetry={refetch} /></div>;

  if ('choices' in data) {
    return (
      <div className="shell max-w-2xl pt-32 md:pt-40">
        <h1 className="font-display text-3xl font-semibold">Qual perfil?</h1>
        <p className="mt-2 text-muted">Há mais de uma pessoa com este nome. Escolha o perfil:</p>
        <ul className="mt-6 space-y-3">
          {data.choices.map((c) => (
            <li key={c.tag}>
              <Link to={personTo(c)!} className="panel flex items-center gap-4 p-4 transition hover:border-line-strong">
                <Avatar name={c.name} hue={c.hue} src={c.avatar} size={48} />
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{c.name}</span>
                  {c.affiliation && <span className="block text-sm text-muted">{c.affiliation}</span>}
                </span>
                <span className="font-mono text-xs text-muted">#{c.tag}</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  const p = data.person;
  const c = content.data;
  return (
    <div className="shell pt-32 md:pt-40">
      <button type="button" onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/'))} className="mb-6 inline-flex items-center gap-1.5 text-sm text-muted hover:text-fg"><ArrowLeft className="size-4" /> Voltar</button>
      <header className="relative overflow-hidden rounded-[22px] border border-line bg-bg-2 p-6 md:p-10">
        <div className="nebula-bg absolute inset-0" aria-hidden />
        <div className="relative flex flex-col gap-6 md:flex-row md:items-center">
          <Avatar name={p.name} hue={p.hue} src={p.avatar} size={168} />
          <div className="min-w-0 flex-1">
            <p className="eyebrow">{p.position || 'Perfil'}</p>
            <h1 className="mt-2 flex flex-wrap items-center gap-3 font-display text-3xl font-semibold md:text-4xl">
              {p.name}
              <span className="font-mono text-sm font-normal text-muted">#{p.tag}</span>
              {p.staff && <span className="inline-flex items-center gap-1 rounded-md border border-primary/40 bg-primary/10 px-2 py-0.5 font-mono text-[10px] tracking-widest text-primary uppercase"><ShieldCheck className="size-3" /> Equipe</span>}
            </h1>
            <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-sm text-muted">
              {p.affiliation && <li className="inline-flex items-center gap-1.5"><Building2 className="size-4" /> {p.affiliation}</li>}
              {p.location && <li className="inline-flex items-center gap-1.5"><MapPin className="size-4" /> {p.location}</li>}
              {p.contactEmail && <li><a href={`mailto:${p.contactEmail}`} className="inline-flex items-center gap-1.5 text-primary hover:underline"><Mail className="size-4" /> {p.contactEmail}</a></li>}
              <li className="inline-flex items-center gap-1.5"><CalendarDays className="size-4" /> Membro desde {formatDateLong(p.memberSince)}</li>
            </ul>
            {p.bio && <p className="mt-4 max-w-2xl leading-relaxed whitespace-pre-line text-fg/85">{p.bio}</p>}
            {!!p.links.length && (
              <ul className="mt-4 flex flex-wrap gap-2">
                {p.links.map((l) => (
                  <li key={l.url}><a href={l.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1 text-sm hover:border-line-strong hover:text-primary">{l.label} <ExternalLink className="size-3.5" /></a></li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </header>

      {(content.loading || !c ? ((p.isAuthor || p.isSpeaker) && <Skeleton className="mt-10 h-64" />) : (
        <div className="mt-12 space-y-14">
          {!!c.events.length && (
            <section>
              <h2 className="mb-5 flex items-center gap-2 font-display text-2xl font-semibold"><Mic className="size-5 text-accent" /> Palestras e eventos</h2>
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{c.events.map((e) => <EventCard key={e.id} event={e} />)}</div>
            </section>
          )}
          {!!c.articles.length && (
            <section>
              <h2 className="mb-5 flex items-center gap-2 font-display text-2xl font-semibold"><PenLine className="size-5 text-accent" /> Artigos</h2>
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{c.articles.map((a) => <ArticleCard key={a.id} article={a} />)}</div>
            </section>
          )}
          {!!c.news.length && (
            <section>
              <h2 className="mb-5 flex items-center gap-2 font-display text-2xl font-semibold"><Newspaper className="size-5 text-accent" /> Notícias</h2>
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{c.news.map((n) => <NewsCard key={n.id} item={n} />)}</div>
            </section>
          )}
        </div>
      ))}
    </div>
  );
}
