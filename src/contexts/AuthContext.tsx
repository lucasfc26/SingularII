import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Role, User } from '@/types';
import { authService, usersService, type RegisterResult } from '@/services';
import { featuresService, type PanelPage } from '@/services/platform';
import { API_MODE, tokenStore } from '@/services/http';
import { CHANGE_EVENT } from '@/services/store';
import { session } from '@/services/session';
import { can as hasFeature, type FeatureKey } from '@/utils/permissions';

interface AuthCtx {
  user: User | null;
  role: Role | undefined;
  /** Panel features granted to the role (from the server in API mode). */
  permissions: string[];
  /** Sidebar pages the person may open (built from the features table). */
  pages: PanelPage[];
  /** True until the features of the signed-in person are known. */
  featuresLoading: boolean;
  login: (email: string, password: string) => Promise<User>;
  register: (input: Parameters<typeof authService.register>[0]) => Promise<RegisterResult>;
  /** Start a session with a user returned by verify-email / reset-password. */
  signIn: (u: User) => void;
  logout: () => void;
  updateProfile: (patch: Partial<User>) => Promise<void>;
  can: (feature: FeatureKey) => boolean;
}

const Ctx = createContext<AuthCtx | null>(null);
const KEY = 'horizonte:session:v4';

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(() => {
    try {
      const raw = localStorage.getItem(KEY);
      return raw ? (JSON.parse(raw) as User) : null;
    } catch {
      return null;
    }
  });
  const [access, setAccess] = useState<{ userId: string | null; permissions: string[]; pages: PanelPage[] }>({ userId: null, permissions: [], pages: [] });

  // API mode: validate the stored token and refresh the profile on load.
  useEffect(() => {
    if (!API_MODE) return;
    if (!tokenStore.get()) {
      setUser(null);
      return;
    }
    authService.me().then(setUser).catch(() => {
      tokenStore.set(null);
      setUser(null);
    });
  }, []);

  // Keep the service layer informed of who is acting (ownership rules).
  session.set(user?.id ?? null, user?.role ?? null);
  useEffect(() => {
    session.set(user?.id ?? null, user?.role ?? null);
  }, [user?.id, user?.role]);

  // Features of the role: asked to the server (or to the demo store) whenever the person changes
  const loadAccess = useCallback(() => {
    if (!user) {
      setAccess({ userId: null, permissions: [], pages: [] });
      return;
    }
    featuresService
      .mine()
      .then((r) => setAccess({ userId: user.id, permissions: r.permissions, pages: r.pages }))
      .catch(() => setAccess({ userId: user.id, permissions: [], pages: [] }));
  }, [user]);
  useEffect(loadAccess, [loadAccess]);
  useEffect(() => {
    const onChange = (e: Event) => (e as CustomEvent).detail === 'features' && loadAccess();
    window.addEventListener(CHANGE_EVENT, onChange);
    return () => window.removeEventListener(CHANGE_EVENT, onChange);
  }, [loadAccess]);

  useEffect(() => {
    try {
      if (user) localStorage.setItem(KEY, JSON.stringify(user));
      else localStorage.removeItem(KEY);
    } catch {
      /* noop */
    }
  }, [user]);

  const login = useCallback(async (email: string, password: string) => {
    const u = await authService.login(email, password);
    setUser(u);
    return u;
  }, []);

  const register = useCallback(async (input: Parameters<AuthCtx['register']>[0]) => {
    const r = await authService.register(input);
    if (r.user && !r.verificationRequired) setUser(r.user);
    return r;
  }, []);

  const signIn = useCallback((u: User) => setUser(u), []);

  const logout = useCallback(() => {
    authService.logout();
    setUser(null);
  }, []);

  const updateProfile = useCallback(
    async (patch: Partial<User>) => {
      if (!user) return;
      const u = await usersService.update(user.id, patch);
      setUser((prev) => ({ ...u, permissions: u.permissions ?? prev?.permissions }));
    },
    [user],
  );

  const ready = !!user && access.userId === user.id;
  // until the list arrives, the server copy sent with the profile is used
  const permissions = ready ? access.permissions : user?.permissions ?? [];
  const value = useMemo<AuthCtx>(
    () => ({
      user,
      role: user?.role,
      permissions,
      pages: ready ? access.pages : [],
      featuresLoading: !!user && !ready,
      login, register, signIn, logout, updateProfile,
      can: (f) => hasFeature(permissions, f),
    }),
    [user, permissions, ready, access.pages, login, register, signIn, logout, updateProfile],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useAuth must be used within AuthProvider');
  return c;
}
