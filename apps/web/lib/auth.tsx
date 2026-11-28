'use client';

import { createContext, useContext, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, ApiError } from './api';
import { disconnectSocket } from './socket';
import type { AuthenticatedUser } from './types';

interface AuthContextValue {
  user: AuthenticatedUser | null;
  loading: boolean;
  /** `email` ou o id do usuário escolhido no cartão da tela de login */
  login: (quem: { email: string } | { userId: string }, password: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthenticatedUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .get<{ user: AuthenticatedUser }>('/auth/me')
      .then((res) => setUser(res.user))
      .catch(() => setUser(null))
      .finally(() => setLoading(false));
  }, []);

  async function login(quem: { email: string } | { userId: string }, password: string) {
    const res = await api.post<{ user: AuthenticatedUser }>('/auth/login', { ...quem, password });
    setUser(res.user);
  }

  async function logout() {
    await api.post('/auth/logout');
    disconnectSocket();
    setUser(null);
  }

  return (
    <AuthContext.Provider value={{ user, loading, login, logout }}>{children}</AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth deve ser usado dentro de AuthProvider');
  return ctx;
}

export function useRequireAuth() {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && !user) router.replace('/login');
  }, [loading, user, router]);

  return { user, loading };
}

export { ApiError };
