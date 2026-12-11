import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, ExternalLink, Mic, Newspaper, PenLine } from 'lucide-react';
import { profilesService } from '@/services';
import { useQuery } from '@/hooks/useQuery';
import { useDocumentTitle } from '@/hooks/dom';
import { Avatar } from '@/components/ui/Misc';
import { ArticleCard, EventCard, NewsCard } from '@/components/content/Cards';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/States';
import NotFound from './NotFound';

/** Public page of an author / speaker: who they are and what they published or presented. */
export default function PublicProfile() {
  const { slug = '' } = useParams();
  const { data: profile, loading, error, refetch } = useQuery(() => profilesService.getBySlug(slug), [slug], ['authors']);
  const content = useQuery(() => (profile ? profilesService.content(profile.id) : Promise.resolve(null)), [profile?.id], ['articles', 'news', 'events']);
  useDocumentTitle(profile?.name ?? 'Perfil');

  if (loading) return <div className="shell pt-40"><Skeleton className="h-56" /></div>;
  if (error && (error as { status?: number }).status === 404) return <NotFound />;
  if (error || !profile) return <div className="shell pt-40"><ErrorState message={error?.message} onRetry={refetch} /></div>;

  const c = content.data;
  const empty = c && !c.articles.length && !c.news.length && !c.events.length;

  return (
    <div className="shell pt-32 md:pt-40">
      <Link to="/artigos" className="mb-6 inline-flex items-center gap-1.5 text-sm text-muted hover:text-fg"><ArrowLeft className="size-4" /> Conteúdos</Link>
      <header className="relative overflow-hidden rounded-[22px] border border-line bg-bg-2 p-6 md:p-10">
        <div className="nebula-bg absolute inset-0" aria-hidden />
        <div className="relative flex flex-col gap-6 md:flex-row md:items-center">
          <Avatar name={profile.name} hue={profile.hue} src={profile.avatar} size={168} />
          <div className="min-w-0 flex-1">
            <p className="eyebrow">{[profile.role, profile.affiliation].filter(Boolean).join(' · ') || 'Perfil'}</p>
            <h1 className="mt-2 font-display text-3xl font-semibold md:text-4xl">{profile.name}</h1>
            {profile.bio && <p className="mt-3 max-w-2xl leading-relaxed text-fg/85">{profile.bio}</p>}
            {!!profile.links?.length && (
              <ul className="mt-4 flex flex-wrap gap-2">
                {profile.links.map((l) => (
                  <li key={l.url}><a href={l.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1 text-sm hover:border-line-strong hover:text-primary">{l.label} <ExternalLink className="size-3.5" /></a></li>
                ))}
              </ul>
            )}
          </div>
        </div>
        {c && (
          <dl className="relative mt-8 grid grid-cols-3 gap-4 border-t border-line pt-6 md:max-w-lg">
            <div><dt className="font-mono text-[10px] tracking-widest text-muted uppercase">Artigos</dt><dd className="mt-1 font-display text-2xl font-semibold">{c.articles.length}</dd></div>
            <div><dt className="font-mono text-[10px] tracking-widest text-muted uppercase">Notícias</dt><dd className="mt-1 font-display text-2xl font-semibold">{c.news.length}</dd></div>
            <div><dt className="font-mono text-[10px] tracking-widest text-muted uppercase">Palestras</dt><dd className="mt-1 font-display text-2xl font-semibold">{c.events.length}</dd></div>
          </dl>
        )}
      </header>

      {content.loading || !c ? <Skeleton className="mt-10 h-64" /> : empty ? (
        <div className="mt-10"><EmptyState title="Ainda sem publicações" description={`${profile.name.split(" ")[0]} ainda não tem artigos, notícias ou palestras publicados.`} /></div>
      ) : (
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
      )}
    </div>
  );
}
