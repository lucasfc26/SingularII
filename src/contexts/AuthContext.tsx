import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Role, User } from '@/types';
import { authService, usersService, type RegisterResult } from '@/services';
import { API_MODE, tokenStore } from '@/services/http';
import { session } from '@/services/session';
import { can as canRole, type Permission } from '@/utils/permissions';

interface AuthCtx {
  user: User | null;
  /** Effective role — staff can "simulate" a lower role in the admin. */
  role: Role | undefined;
  simulatedRole: Role | null;
  simulateRole: (r: Role | null) => void;
  login: (email: string, password: string) => Promise<User>;
  register: (input: Parameters<typeof authService.register>[0]) => Promise<RegisterResult>;
  /** Start a session with a user returned by verify-email / reset-password. */
  signIn: (u: User) => void;
  logout: () => void;
  updateProfile: (patch: Partial<User>) => Promise<void>;
  can: (p: Permission) => boolean;
}

const Ctx = createContext<AuthCtx | null>(null);
const KEY = 'horizonte:session:v3';

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(() => {
    try {
      const raw = localStorage.getItem(KEY);
      return raw ? (JSON.parse(raw) as User) : null;
    } catch {
      return null;
    }
  });
  const [simulatedRole, setSimulatedRole] = useState<Role | null>(null);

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
  const effectiveRole = simulatedRole ?? user?.role ?? null;
  session.set(user?.id ?? null, effectiveRole);
  useEffect(() => {
    session.set(user?.id ?? null, effectiveRole);
  }, [user?.id, effectiveRole]);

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
    setSimulatedRole(null);
    return u;
  }, []);

  const register = useCallback(async (input: Parameters<AuthCtx['register']>[0]) => {
    const r = await authService.register(input);
    if (r.user && !r.verificationRequired) setUser(r.user);
    return r;
  }, []);

  const signIn = useCallback((u: User) => {
    setUser(u);
    setSimulatedRole(null);
  }, []);

  const logout = useCallback(() => {
    authService.logout();
    setUser(null);
    setSimulatedRole(null);
  }, []);

  const updateProfile = useCallback(
    async (patch: Partial<User>) => {
      if (!user) return;
      const u = await usersService.update(user.id, patch);
      setUser(u);
    },
    [user],
  );

  const role = simulatedRole ?? user?.role;
  const value = useMemo<AuthCtx>(
    () => ({ user, role, simulatedRole, simulateRole: setSimulatedRole, login, register, signIn, logout, updateProfile, can: (p) => canRole(role, p) }),
    [user, role, simulatedRole, login, register, signIn, logout, updateProfile],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useAuth must be used within AuthProvider');
  return c;
}
