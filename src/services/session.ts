import type { Role } from '@/types';

/**
 * Who is acting right now — set by AuthContext so services can stamp
 * `createdById` and apply ownership rules in demo (localStorage) mode.
 * In API mode the backend derives the same information from the token.
 */
let current: { userId: string | null; role: Role | null } = { userId: null, role: null };

export const session = {
  set: (userId: string | null, role: Role | null) => {
    current = { userId, role };
  },
  get: () => current,
};

export const isAdminRole = (role?: Role | null) => role === 'superadmin' || role === 'admin';

/** Admins manage everything; editors/colaboradores only what they created. */
export const canManageItem = (item: { createdById?: string }, userId = current.userId, role = current.role) =>
  isAdminRole(role) || (!!userId && item.createdById === userId);
