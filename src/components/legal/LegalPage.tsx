import { useEffect, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { PageHero } from '@/components/layout/PageHero';
import { useDocumentTitle } from '@/hooks/dom';

export interface LegalSection { id: string; title: string; body: ReactNode }

/** Layout of the legal pages: summary, table of contents and numbered sections with anchors. */
export function LegalPage({ eyebrow, title, intro, updatedAt, sections }: { eyebrow: string; title: string; intro: string; updatedAt: string; sections: LegalSection[] }) {
  useDocumentTitle(title);
  const { hash } = useLocation();
  // open straight at a section (e.g. /privacidade#cookies from the cookie banner)
  useEffect(() => {
    if (!hash) return;
    const t = setTimeout(() => document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 350);
    return () => clearTimeout(t);
  }, [hash]);

  return (
    <>
      <PageHero eyebrow={eyebrow} title={title} description={intro}>
        <p className="font-mono text-xs text-muted">Última atualização: {updatedAt}</p>
      </PageHero>
      <div className="shell grid max-w-6xl gap-10 lg:grid-cols-[240px_1fr]">
        <nav aria-label="Nesta página" className="lg:sticky lg:top-28 lg:self-start">
          <p className="eyebrow mb-3 text-muted">Nesta página</p>
          <ol className="space-y-1.5 text-sm">
            {sections.map((s, i) => (
              <li key={s.id}>
                <a href={`#${s.id}`} onClick={(e) => { e.preventDefault(); document.getElementById(s.id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); history.replaceState(null, '', `#${s.id}`); }} className="flex gap-2 text-muted transition hover:text-fg">
                  <span className="font-mono text-xs">{String(i + 1).padStart(2, '0')}</span> {s.title}
                </a>
              </li>
            ))}
          </ol>
        </nav>
        <div className="legal min-w-0 max-w-3xl space-y-12">
          {sections.map((s, i) => (
            <section key={s.id} id={s.id} className="scroll-mt-28 border-t border-line pt-8">
              <p className="font-mono text-xs text-muted">{String(i + 1).padStart(2, '0')}</p>
              <h2 className="mt-1 font-display text-2xl font-semibold">{s.title}</h2>
              <div className="mt-4 space-y-4 leading-relaxed text-fg/85 [&_a]:text-primary [&_a:hover]:underline [&_li]:ml-5 [&_li]:list-disc [&_li]:pl-1 [&_strong]:text-fg [&_ul]:space-y-2">{s.body}</div>
            </section>
          ))}
        </div>
      </div>
    </>
  );
}

/** Simple responsive table for the legal pages. */
export function LegalTable({ head, rows }: { head: string[]; rows: ReactNode[][] }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-line">
      <table className="w-full min-w-[560px] text-left text-sm">
        <thead className="bg-fg/[0.03]">
          <tr>{head.map((h) => <th key={h} className="px-4 py-2.5 font-mono text-[10.5px] font-medium tracking-[0.1em] text-muted uppercase">{h}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((r, i) => <tr key={i} className="border-t border-line align-top">{r.map((c, j) => <td key={j} className="px-4 py-3 text-[13.5px]">{c}</td>)}</tr>)}
        </tbody>
      </table>
    </div>
  );
}
