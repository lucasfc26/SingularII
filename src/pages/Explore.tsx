import { categories } from '@/data/taxonomy';
import { PageHero } from '@/components/layout/PageHero';
import { TopicGrid } from '@/components/cosmic/TopicGrid';
import { GridSkeleton } from '@/components/ui/States';
import { useDocumentTitle } from '@/hooks/dom';
import { useTopics } from '@/hooks/useTaxonomy';
import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';

const COUNT = ['Nenhuma', 'Uma', 'Duas', 'Três', 'Quatro', 'Cinco', 'Seis', 'Sete', 'Oito', 'Nove', 'Dez', 'Onze', 'Doze'];

export default function Explore() {
  useDocumentTitle('Explorar');
  const { topics, loading } = useTopics();
  const n = topics.length;
  const count = COUNT[n] ?? String(n);
  return (
    <>
      <PageHero
        eyebrow="Exploração científica"
        title={<>{loading && !n ? 'Fronteiras' : `${count} ${n === 1 ? 'fronteira' : 'fronteiras'}`} do <span className="text-gradient">conhecimento.</span></>}
        description="Cada área reúne artigos, notícias, eventos e imagens. Escolha uma porta de entrada — as conexões entre elas aparecem pelo caminho."
      />
      <section className="shell" aria-label="Áreas da ciência">
        {loading && !n ? <GridSkeleton count={6} /> : <TopicGrid topics={topics} />}
      </section>
      <section className="shell mt-28" aria-labelledby="cats">
        <div className="mb-8 flex items-end justify-between">
          <h2 id="cats" className="font-display text-3xl font-semibold md:text-4xl">Por categoria editorial</h2>
        </div>
        <ul className="grid gap-px overflow-hidden rounded-2xl border border-line bg-line sm:grid-cols-2 lg:grid-cols-4">
          {categories.map((c, i) => (
            <li key={c.id} className="bg-bg">
              <Link to={`/categorias/${c.slug}`} className="group flex h-full flex-col justify-between gap-8 p-6 transition hover:bg-surface/60">
                <span className="flex items-center justify-between">
                  <span className="font-mono text-[11px] text-muted">{String(i + 1).padStart(2, '0')}</span>
                  <ArrowUpRight className="size-4 text-muted transition group-hover:text-fg" />
                </span>
                <span>
                  <span className="mb-3 block h-px w-10" style={{ background: c.hue, boxShadow: `0 0 12px ${c.hue}` }} />
                  <span className="block font-display text-xl font-semibold">{c.name}</span>
                  <span className="mt-1.5 block text-sm text-muted">{c.description}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
