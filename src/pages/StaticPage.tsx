import { PageHero } from '@/components/layout/PageHero';
import { useDocumentTitle } from '@/hooks/dom';
import { Button } from '@/components/ui/Button';
import { Mail } from 'lucide-react';
import { useSiteSettings } from '@/contexts/SettingsContext';

type PageKey = 'sobre' | 'contato';

type Emails = ReturnType<typeof useSiteSettings>['email'];

/** Texts of the institutional pages; e-mails come from Configurações. */
const PAGES = (email: Emails): Record<PageKey, { eyebrow: string; title: string; intro: string; sections: [string, string][] }> => ({
  sobre: {
    eyebrow: 'Institucional',
    title: 'Um observatório aberto a todos.',
    intro: 'A SingularII nasceu da convicção de que a ciência fica mais bonita quando é compartilhada. Reunimos pesquisadores, jornalistas e educadores para explicar o Universo com rigor e encantamento.',
    sections: [
      ['Nossa missão', 'Tornar acessível o conhecimento produzido em física, astrofísica e cosmologia, sem simplificações que distorçam a ciência e sem jargão que afaste o público.'],
      ['Como trabalhamos', 'Todos os artigos são revisados por pelo menos um especialista da área. Indicamos fontes e referências primárias sempre que possível, e corrigimos publicamente qualquer erro.'],
      ['Imagens', 'Usamos principalmente imagens da NASA Image and Video Library, que estão em domínio público, sempre com o crédito da missão ou instituição responsável.'],
    ],
  },
  contato: {
    eyebrow: 'Fale conosco',
    title: 'Envie um sinal.',
    intro: 'Sugestões de pauta, parcerias para eventos, correções ou dúvidas: respondemos em até três dias úteis.',
    sections: [
      ['Redação', `${email('editorial')} — sugestões de temas, entrevistas e correções.`],
      ['Eventos', `${email('events')} — propostas de palestras, observações e parcerias com escolas.`],
      ['Imprensa e institucional', email('press')],
    ],
  },
});

export default function StaticPage({ page }: { page: PageKey }) {
  const { email } = useSiteSettings();
  const c = PAGES(email)[page];
  useDocumentTitle(c.title);
  return (
    <>
      <PageHero eyebrow={c.eyebrow} title={c.title} description={c.intro}>
        {page === 'contato' && <Button href={`mailto:${email('contact')}`} icon={<Mail className="size-4" />}>{email('contact')}</Button>}
      </PageHero>
      <div className="shell max-w-3xl space-y-10">
        {c.sections.map(([h, t], i) => (
          <section key={h} className="grid gap-3 border-t border-line pt-8 md:grid-cols-[180px_1fr]">
            <p className="font-mono text-xs text-muted">{String(i + 1).padStart(2, '0')}</p>
            <div>
              <h2 className="font-display text-xl font-semibold">{h}</h2>
              <p className="mt-2 leading-relaxed text-muted">{t}</p>
            </div>
          </section>
        ))}
      </div>
    </>
  );
}
