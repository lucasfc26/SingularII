/**
 * Panel features. The catalog below holds the defaults; the database holds
 * the current state (tables Feature and RoleFeature), cached here in memory.
 * `can()` answers from the database grants once they are loaded.
 */
import type { PrismaClient } from '@prisma/client';

export type Role = 'superadmin' | 'admin' | 'editor' | 'colaborador' | 'leitor';
export const ROLES: Role[] = ['superadmin', 'admin', 'editor', 'colaborador', 'leitor'];
export const STAFF_ROLES: Role[] = ['superadmin', 'admin', 'editor', 'colaborador'];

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

export interface FeatureDef {
  key: string;
  kind: 'page' | 'action';
  label: string;
  description?: string;
  group: string;
  path?: string;
  icon?: string;
  /** Roles that get the feature when it is first created. */
  roles: Role[];
}

const STAFF: Role[] = STAFF_ROLES;
const ADMINS: Role[] = ['superadmin', 'admin'];
const EDITORS: Role[] = ['superadmin', 'admin', 'editor'];

/** Default catalog — synced into the database on start (new features only). */
export const FEATURES: FeatureDef[] = [
  // pages (sidebar items and panel routes), in sidebar order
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
  // actions (checked by the API)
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
/** Features the superadmin always keeps (cannot lock themselves out). */
export const LOCKED_FOR_SUPERADMIN = ['page:admins', 'admins:manage', 'page:dashboard'];

const defaults = new Map<string, Set<string>>(ROLES.map((r) => [r, new Set(FEATURES.filter((f) => f.roles.includes(r)).map((f) => f.key))]));
let grants: Map<string, Set<string>> | null = null;

export const isRole = (r: unknown): r is Role => typeof r === 'string' && (ROLES as string[]).includes(r);

/** Features granted to a role (database state, or the defaults before it loads). */
export function featuresOf(role: string | undefined): string[] {
  if (!isRole(role)) return [];
  if (role === 'superadmin') return ALL_FEATURES;
  return [...((grants ?? defaults).get(role) ?? [])];
}

export const can = (role: string | undefined, p: Permission | string) =>
  isRole(role) && (role === 'superadmin' || ((grants ?? defaults).get(role)?.has(p) ?? false));

export const isAdmin = (role?: string) => role === 'superadmin' || role === 'admin';
export const isStaff = (role?: string) => !!role && (STAFF_ROLES as string[]).includes(role);

/** Admins manage everything; editors/colaboradores only items they created. */
export const canManage = (user: { id: string; role: string } | undefined, item: { createdById?: string | null }) =>
  !!user && (isAdmin(user.role) || (!!item.createdById && item.createdById === user.id));

/** Reload the role grants from the database. */
export async function loadGrants(prisma: PrismaClient) {
  const rows = await prisma.roleFeature.findMany();
  const next = new Map<string, Set<string>>(ROLES.map((r) => [r, new Set<string>()]));
  for (const r of rows) next.get(r.role)?.add(r.featureKey);
  grants = next;
}

/**
 * Write the catalog into the database: new features are created with their
 * default roles; existing ones keep the grants chosen by the superadmin.
 */
export async function syncFeatures(prisma: PrismaClient) {
  const existing = new Set((await prisma.feature.findMany({ select: { key: true } })).map((f) => f.key));
  for (const [i, f] of FEATURES.entries()) {
    const data = { kind: f.kind, label: f.label, description: f.description ?? '', group: f.group, position: i, path: f.path ?? null, icon: f.icon ?? null };
    if (existing.has(f.key)) {
      await prisma.feature.update({ where: { key: f.key }, data });
    } else {
      await prisma.feature.create({ data: { key: f.key, ...data } });
      await prisma.roleFeature.createMany({ data: f.roles.map((role) => ({ role, featureKey: f.key })), skipDuplicates: true });
    }
  }
  await prisma.feature.deleteMany({ where: { key: { notIn: ALL_FEATURES } } });
  await loadGrants(prisma);
}

/** Used by the tests to go back to the default grants. */
export function resetGrantsCache() {
  grants = null;
}
