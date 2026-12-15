import type { PlatformSettings } from '@/types';

/** Main pages of the site the superadmin can switch off (Configurações → Páginas do site). */
export type SiteSection = 'articles' | 'news' | 'events' | 'live' | 'opportunities' | 'courses';
type SectionSetting = 'articlesEnabled' | 'newsEnabled' | 'eventsEnabled' | 'liveEnabled' | 'opportunitiesEnabled' | 'coursesEnabled';

export const SECTIONS: { key: SiteSection; setting: SectionSetting; label: string; path: string; description: string }[] = [
  { key: 'news', setting: 'newsEnabled', label: 'Notícias', path: '/noticias', description: 'Lista e páginas das notícias, a seção de notícias da página inicial e a faixa “Agora”.' },
  { key: 'articles', setting: 'articlesEnabled', label: 'Artigos', path: '/artigos', description: 'Lista e páginas dos artigos e o carrossel de destaques da página inicial.' },
  { key: 'events', setting: 'eventsEnabled', label: 'Eventos', path: '/eventos', description: 'Agenda, páginas dos eventos e inscrições, e a agenda da página inicial.' },
  { key: 'live', setting: 'liveEnabled', label: 'Ao Vivo', path: '/ao-vivo', description: 'A página Ao Vivo e as salas de transmissão.' },
  { key: 'opportunities', setting: 'opportunitiesEnabled', label: 'Vagas', path: '/vagas', description: 'Estágios, bolsas, projetos e iniciação científica, com as inscrições dos alunos.' },
  { key: 'courses', setting: 'coursesEnabled', label: 'Cursos', path: '/cursos', description: 'Cursos com aulas, tempo mínimo por aula, prova final e certificado.' },
];

/** Missing value = on (older data has no switch). */
export const sectionEnabled = (s: Partial<PlatformSettings> | undefined, key: SiteSection) =>
  s?.[SECTIONS.find((x) => x.key === key)!.setting] !== false;

/** Section a public route belongs to (e.g. /eventos/semana → events). */
export function sectionForPath(pathname: string): SiteSection | undefined {
  return SECTIONS.find((s) => pathname === s.path || pathname.startsWith(`${s.path}/`))?.key;
}
