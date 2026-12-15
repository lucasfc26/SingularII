import type { Role } from '@/types';

/**
 * Panel features. In API mode the server sends the features of the signed-in
 * person (tables Feature/RoleFeature); this catalog is the same default set,
 * used by the demo (localStorage) mode and as labels.
 */
export type Permission =
  | 'dashboard:view'
  | 'content:create'
  | 'content:edit'
  | 'content:publish'
  | 'content:delete'
  | 'taxonomy:manage'
  | 'events:manage'
  | 'events:delete'
  | 'media:upload'
  | 'media:delete'
  | 'users:view'
  | 'users:manage'
  | 'admins:manage'
  | 'settings:manage'
  | 'home:manage'
  | 'topics:manage'
  | 'levels:manage'
  | 'certificates:manage'
  | 'comments:moderate'
  | 'ticker:manage'
  | 'opportunities:manage'
  | 'courses:manage'
  | 'newsletter:send';

export type PageKey =
  | 'page:dashboard' | 'page:articles' | 'page:news' | 'page:events' | 'page:opportunities' | 'page:courses' | 'page:downloads' | 'page:supporters'
  | 'page:comments' | 'page:ticker' | 'page:newsletter' | 'page:home' | 'page:topics' | 'page:levels' | 'page:users' | 'page:admins' | 'page:settings';

export type FeatureKey = Permission | PageKey;

export interface FeatureDef {
  key: FeatureKey;
  kind: 'page' | 'action';
  label: string;
  group: string;
  path?: string;
  icon?: string;
  roles: Role[];
}

export const ROLE_LABEL: Record<Role, string> = {
  superadmin: 'Superadministrador',
  admin: 'Administrador',
  editor: 'Editor',
  colaborador: 'Colaborador',
  leitor: 'Leitor',
};

export const ADMIN_ROLES: Role[] = ['superadmin', 'admin', 'editor', 'colaborador'];
const STAFF = ADMIN_ROLES;
const ADMINS: Role[] = ['superadmin', 'admin'];
const EDITORS: Role[] = ['superadmin', 'admin', 'editor'];

/** Same catalog as server/src/lib/permissions.ts (sidebar order). */
export const FEATURES: FeatureDef[] = [
  { key: 'page:dashboard', kind: 'page', label: 'Dashboard', group: 'Páginas', path: '/admin', icon: 'dashboard', roles: STAFF },
  { key: 'page:articles', kind: 'page', label: 'Artigos', group: 'Páginas', path: '/admin/artigos', icon: 'articles', roles: STAFF },
  { key: 'page:news', kind: 'page', label: 'Notícias', group: 'Páginas', path: '/admin/noticias', icon: 'news', roles: STAFF },
  { key: 'page:events', kind: 'page', label: 'Eventos', group: 'Páginas', path: '/admin/eventos', icon: 'events', roles: EDITORS },
  { key: 'page:opportunities', kind: 'page', label: 'Vagas', group: 'Páginas', path: '/admin/vagas', icon: 'opportunities', roles: EDITORS },
  { key: 'page:courses', kind: 'page', label: 'Cursos', group: 'Páginas', path: '/admin/cursos', icon: 'courses', roles: STAFF },
  { key: 'page:downloads', kind: 'page', label: 'Downloads', group: 'Páginas', path: '/admin/downloads', icon: 'downloads', roles: STAFF },
  { key: 'page:supporters', kind: 'page', label: 'Apoiadores', group: 'Páginas', path: '/admin/apoiadores', icon: 'supporters', roles: EDITORS },
  { key: 'page:comments', kind: 'page', label: 'Comentários', group: 'Páginas', path: '/admin/comentarios', icon: 'comments', roles: EDITORS },
  { key: 'page:ticker', kind: 'page', label: 'Faixa “Agora”', group: 'Páginas', path: '/admin/faixa-agora', icon: 'ticker', roles: EDITORS },
  { key: 'page:newsletter', kind: 'page', label: 'Newsletter', group: 'Páginas', path: '/admin/newsletter', icon: 'newsletter', roles: ADMINS },
  { key: 'page:home', kind: 'page', label: 'Página inicial', group: 'Páginas', path: '/admin/pagina-inicial', icon: 'home', roles: ADMINS },
  { key: 'page:topics', kind: 'page', label: 'Temas', group: 'Páginas', path: '/admin/temas', icon: 'topics', roles: ADMINS },
  { key: 'page:levels', kind: 'page', label: 'Níveis', group: 'Páginas', path: '/admin/niveis', icon: 'levels', roles: ADMINS },
  { key: 'page:users', kind: 'page', label: 'Usuários', group: 'Páginas', path: '/admin/usuarios', icon: 'users', roles: EDITORS },
  { key: 'page:admins', kind: 'page', label: 'Equipe e permissões', group: 'Páginas', path: '/admin/administradores', icon: 'admins', roles: ['superadmin'] },
  { key: 'page:settings', kind: 'page', label: 'Configurações', group: 'Páginas', path: '/admin/configuracoes', icon: 'settings', roles: ADMINS },
  { key: 'dashboard:view', kind: 'action', label: 'Ver estatísticas do painel', group: 'Painel', roles: STAFF },
  { key: 'content:create', kind: 'action', label: 'Criar conteúdos', group: 'Conteúdo', roles: STAFF },
  { key: 'content:edit', kind: 'action', label: 'Editar conteúdos', group: 'Conteúdo', roles: STAFF },
  { key: 'content:publish', kind: 'action', label: 'Publicar e agendar', group: 'Conteúdo', roles: EDITORS },
  { key: 'content:delete', kind: 'action', label: 'Excluir conteúdos', group: 'Conteúdo', roles: EDITORS },
  { key: 'taxonomy:manage', kind: 'action', label: 'Gerenciar categorias', group: 'Conteúdo', roles: EDITORS },
  { key: 'comments:moderate', kind: 'action', label: 'Moderar comentários', group: 'Conteúdo', roles: EDITORS },
  { key: 'ticker:manage', kind: 'action', label: 'Editar a faixa “Agora” das notícias', group: 'Conteúdo', roles: EDITORS },
  { key: 'events:manage', kind: 'action', label: 'Gerenciar eventos', group: 'Eventos', roles: EDITORS },
  { key: 'events:delete', kind: 'action', label: 'Excluir eventos', group: 'Eventos', roles: ADMINS },
  { key: 'certificates:manage', kind: 'action', label: 'Liberar e emitir certificados', group: 'Eventos', roles: EDITORS },
  { key: 'opportunities:manage', kind: 'action', label: 'Publicar vagas e avaliar inscrições', group: 'Vagas', roles: EDITORS },
  { key: 'courses:manage', kind: 'action', label: 'Criar cursos, aulas e provas e corrigir provas', group: 'Cursos', roles: STAFF },
  { key: 'media:upload', kind: 'action', label: 'Enviar arquivos e mídia', group: 'Downloads', roles: STAFF },
  { key: 'media:delete', kind: 'action', label: 'Excluir arquivos e mídia', group: 'Downloads', roles: EDITORS },
  { key: 'users:view', kind: 'action', label: 'Ver usuários', group: 'Pessoas', roles: EDITORS },
  { key: 'users:manage', kind: 'action', label: 'Gerenciar usuários', group: 'Pessoas', roles: ADMINS },
  { key: 'admins:manage', kind: 'action', label: 'Gerenciar equipe e permissões', group: 'Pessoas', roles: ['superadmin'] },
  { key: 'newsletter:send', kind: 'action', label: 'Enviar newsletter', group: 'Plataforma', roles: ADMINS },
  { key: 'home:manage', kind: 'action', label: 'Definir o carrossel da página inicial', group: 'Plataforma', roles: ADMINS },
  { key: 'topics:manage', kind: 'action', label: 'Gerenciar temas', group: 'Plataforma', roles: ADMINS },
  { key: 'levels:manage', kind: 'action', label: 'Gerenciar níveis', group: 'Plataforma', roles: ADMINS },
  { key: 'settings:manage', kind: 'action', label: 'Configurações da plataforma', group: 'Plataforma', roles: ADMINS },
];

export const ALL_FEATURES = FEATURES.map((f) => f.key);

/** Default features of a role (demo mode, before the server answers). */
export const defaultFeatures = (role?: Role | null): FeatureKey[] =>
  !role ? [] : role === 'superadmin' ? ALL_FEATURES : FEATURES.filter((f) => f.roles.includes(role)).map((f) => f.key);

/** Does a set of granted features include this one? */
export const can = (granted: readonly string[] | undefined, feature: FeatureKey | string) => !!granted?.includes(feature);

/** Panel page that owns a route (longest matching path). */
export function pageForPath(pathname: string): FeatureDef | undefined {
  const pages = FEATURES.filter((f) => f.kind === 'page' && f.path);
  return pages
    .filter((p) => (p.path === '/admin' ? pathname === '/admin' || pathname === '/admin/' : pathname === p.path || pathname.startsWith(`${p.path}/`)))
    .sort((a, b) => b.path!.length - a.path!.length)[0];
}

export const isStaff = (role?: Role) => !!role && ADMIN_ROLES.includes(role);

/** Admins see and manage everything; other staff only what they created. */
export const isAdminRole = (role?: Role | null) => role === 'superadmin' || role === 'admin';
