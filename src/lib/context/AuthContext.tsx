'use client';
import React, { createContext, useContext, useEffect, useState } from 'react';
import { getCurrentUser, logout as doLogout, login as doLogin } from '@/lib/services/authService';
import type { LocalUser } from '@/lib/db/types';

type AuthState = {
  user: LocalUser | null;
  loading: boolean;
  login: (u: string, p: string) => Promise<void>;
  logout: () => void;
  refresh: () => Promise<void>;
};

const Ctx = createContext<AuthState>({ user: null, loading: true, login: async () => {}, logout: () => {}, refresh: async () => {} });

export function useAuth() { return useContext(Ctx); }

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<LocalUser | null>(null);
  const [loading, setLoading] = useState(true);
  const refresh = async () => {
    setLoading(true);
    const u = await getCurrentUser();
    setUser(u);
    setLoading(false);
  };
  useEffect(() => { refresh(); }, []);
  const login = async (u: string, p: string) => {
    const logged = await doLogin(u, p);
    setUser(logged);
  };
  const logout = () => { doLogout(); setUser(null); };
  return <Ctx.Provider value={{ user, loading, login, logout, refresh }}>{children}</Ctx.Provider>;
}
