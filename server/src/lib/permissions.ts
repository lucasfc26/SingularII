/** Mirrors src/utils/permissions.ts in the frontend — the server is the source of truth. */
export type Role = 'superadmin' | 'admin' | 'editor' | 'colaborador' | 'leitor';
export const ROLES: Role[] = ['superadmin', 'admin', 'editor', 'colaborador', 'leitor'];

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
  | 'certificates:manage';

export const ALL_PERMISSIONS: Permission[] = [
  'dashboard:view', 'content:create', 'content:edit', 'content:publish', 'content:delete', 'taxonomy:manage',
  'events:manage', 'events:delete', 'media:upload', 'media:delete', 'users:view', 'users:manage', 'admins:manage',
  'settings:manage', 'home:manage', 'topics:manage', 'levels:manage', 'certificates:manage',
];

export const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  superadmin: ALL_PERMISSIONS,
  admin: ALL_PERMISSIONS.filter((p) => p !== 'admins:manage'),
  editor: [
    'dashboard:view', 'content:create', 'content:edit', 'content:publish', 'content:delete', 'taxonomy:manage',
    'events:manage', 'media:upload', 'media:delete', 'users:view', 'certificates:manage',
  ],
  colaborador: ['dashboard:view', 'content:create', 'content:edit', 'media:upload'],
  leitor: [],
};

export const isRole = (r: unknown): r is Role => typeof r === 'string' && (ROLES as string[]).includes(r);
export const can = (role: string | undefined, p: Permission) => isRole(role) && ROLE_PERMISSIONS[role].includes(p);
export const isAdmin = (role?: string) => role === 'superadmin' || role === 'admin';
export const isStaff = (role?: string) => role === 'superadmin' || role === 'admin' || role === 'editor' || role === 'colaborador';

/** Admins manage everything; editors/colaboradores only items they created. */
export const canManage = (user: { id: string; role: string } | undefined, item: { createdById?: string | null }) =>
  !!user && (isAdmin(user.role) || (!!item.createdById && item.createdById === user.id));
