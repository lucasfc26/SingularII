import { Link } from 'react-router-dom';
import { ExternalLink, Github, GraduationCap, Instagram, Mail, MapPin, Youtube } from 'lucide-react';
import { MaselCorpLogo } from './MaselCorpLogo';
import { INSTITUTION, INSTITUTION_LOGOS } from '@/data/institution';
import { Logo } from './Logo';
import { NewsletterForm } from '../home/NewsletterForm';
import { categories } from '@/data/taxonomy';
import { useNav } from './Header';
import { useSiteSettings } from '@/contexts/SettingsContext';
import { openConsentPreferences } from '@/utils/consent';

/** Company that developed the platform. */
export const DEVELOPER = { name: 'MaselCorp', url: 'https://www.maselcorp.com.br' };

const social = [
  { label: 'YouTube da Pós-Graduação em Física da UFC', href: 'https://www.youtube.com/@PosgradF%C3%ADsicaUFC', icon: Youtube },
  { label: 'Instagram', href: 'https://www.instagram.com/universidadeindoaescola', icon: Instagram },
  { label: DEVELOPER.name, href: DEVELOPER.url, icon: MaselCorpLogo },
  { label: 'GitHub', href: 'https://github.com/lucasfc26/', icon: Github },
];

const institutional = [
  { to: '/sobre', label: 'Sobre a SingularII' },
  { to: '/contato', label: 'Contato' },
  { to: '/cadastro', label: 'Criar conta' },
  { to: '/admin', label: 'Área da equipe' },
];

export function Footer() {
  const { email, settings } = useSiteSettings();
  const nav = useNav();
  return (
    <footer className="relative z-10 mt-24 overflow-hidden border-t border-line bg-bg">
      <div className="nebula-bg absolute inset-0 opacity-80" aria-hidden />
      <div className="star-dust absolute inset-0 opacity-50" aria-hidden />
      <div className="pointer-events-none absolute -bottom-[60%] left-1/2 aspect-square w-[140%] -translate-x-1/2 rounded-full border border-line opacity-60" aria-hidden />
      <div className="shell relative py-16 md:py-20">
        <div className="grid grid-cols-1 gap-12 lg:grid-cols-[1.3fr_2fr]">
          <div className="max-w-sm min-w-0">
            <Logo size="lg" />
            <p className="mt-5 text-sm leading-relaxed text-muted">
              Um observatório digital para quem nunca deixou de perguntar. Artigos, notícias, eventos e imagens sobre física, astrofísica e cosmologia — com rigor e encantamento.
            </p>
            <a href={INSTITUTION.url} target="_blank" rel="noopener noreferrer" className="group mt-5 flex items-start gap-3 rounded-xl border border-line p-3 transition hover:border-line-strong">
              <GraduationCap className="mt-0.5 size-5 shrink-0 text-accent" aria-hidden />
              <span className="text-sm">
                <span className="block font-medium text-fg">{INSTITUTION.name}</span>
                <span className="block text-muted">{INSTITUTION.sector}</span>
                <span className="mt-1 flex items-center gap-1 font-mono text-xs text-accent">{INSTITUTION.urlLabel} <ExternalLink className="size-3" aria-hidden /></span>
              </span>
            </a>
            {settings.newsletterEnabled && (
              <div className="mt-6">
                <p className="mb-3 text-sm font-medium">Newsletter semanal</p>
                <NewsletterForm compact />
              </div>
            )}
            <ul className="mt-6 flex gap-2">
              {social.map(({ label, href, icon: Icon }) => (
                <li key={label}>
                  <a href={href} target="_blank" rel="noopener noreferrer" aria-label={label} className="grid size-9 place-items-center rounded-full border border-line text-muted transition hover:-translate-y-0.5 hover:border-line-strong hover:text-fg">
                    <Icon className="size-4" />
                  </a>
                </li>
              ))}
            </ul>
          </div>
          <div className="grid min-w-0 grid-cols-2 gap-x-6 gap-y-10 sm:grid-cols-4 sm:gap-x-8">
            <FooterCol title="Navegação" links={nav.map((n) => ({ to: n.to, label: n.label }))} />
            <FooterCol title="Categorias" links={categories.map((c) => ({ to: `/categorias/${c.slug}`, label: c.name }))} />
            <FooterCol title="Institucional" links={institutional} />
            <div className="col-span-2 min-w-0 sm:col-span-1">
              <p className="eyebrow mb-4 text-muted">Contato</p>
              <ul className="space-y-3 text-sm text-muted [overflow-wrap:anywhere]">
                <li className="flex items-start gap-2">
                  <Mail className="mt-0.5 size-4 shrink-0" aria-hidden />
                  <a href={`mailto:${email('contact')}`} className="transition hover:text-fg">{email('contact')}</a>
                </li>
                <li className="flex items-start gap-2">
                  <MapPin className="mt-0.5 size-4 shrink-0" aria-hidden />
                  <span>
                    {INSTITUTION.sector} · {INSTITUTION.name}
                    <br />
                    {INSTITUTION.city}/{INSTITUTION.state} · {INSTITUTION.country}
                  </span>
                </li>
              </ul>
            </div>
          </div>
        </div>
        <section aria-labelledby="realizacao-portal" className="mt-16 flex flex-col items-center gap-5 border-t border-line pt-10 sm:flex-row sm:justify-between">
          <p id="realizacao-portal" className="max-w-xs text-center text-sm text-muted sm:text-left">
            <span className="eyebrow mb-1.5 block text-muted">Realização</span>
            Portal gerenciado pela Física da Universidade Federal do Ceará.
          </p>
          <ul className="flex flex-wrap items-center justify-center gap-3">
            {INSTITUTION_LOGOS.map((l) => (
              <li key={l.src}>
                <a href={l.href} target="_blank" rel="noopener noreferrer" title={l.name} className="flex h-24 items-center rounded-xl bg-white px-4 py-2.5 shadow-sm ring-1 ring-black/5 transition hover:-translate-y-0.5 hover:shadow-md">
                  <img src={l.src} alt={l.name} width={l.width} height={l.height} loading="lazy" decoding="async" className="h-full w-auto object-contain" />
                </a>
              </li>
            ))}
          </ul>
        </section>
        <div className="mt-10 flex flex-col gap-4 border-t border-line pt-6 text-xs text-muted sm:flex-row sm:items-center sm:justify-between">
          <p>
            © {new Date().getFullYear()} SingularII · {INSTITUTION.city}/{INSTITUTION.state}.
          </p>
          <a href={DEVELOPER.url} target="_blank" rel="noopener noreferrer" className="group inline-flex items-center gap-2 self-start text-fg transition hover:opacity-80 sm:self-auto dark:text-white" title={`Desenvolvido por ${DEVELOPER.name}`}>
            <span className="text-muted">Desenvolvido por</span>
            <MaselCorpLogo className="h-6 w-auto" />
            <span className="font-display text-sm font-semibold tracking-wide">{DEVELOPER.name}</span>
          </a>
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            <Link to="/privacidade" className="transition hover:text-fg">Política de privacidade</Link>
            <Link to="/termos" className="transition hover:text-fg">Termos de uso</Link>
            <button type="button" onClick={openConsentPreferences} className="transition hover:text-fg">Preferências de cookies</button>
          </div>
        </div>
      </div>
    </footer>
  );
}

function FooterCol({ title, links }: { title: string; links: { to: string; label: string }[] }) {
  return (
    <div className="min-w-0 [overflow-wrap:anywhere]">
      <p className="eyebrow mb-4 text-muted">{title}</p>
      <ul className="space-y-2.5">
        {links.map((l) => (
          <li key={l.to}>
            <Link to={l.to} className="text-sm text-fg/80 transition hover:text-fg">{l.label}</Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
