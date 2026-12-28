import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiClient, getStoredToken, setStoredToken } from '../api/client';
import type { ReadinessResponse, User } from '../types/api';

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  readiness: ReadinessResponse | null;
  refreshReadiness: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  register: (payload: {
    name: string;
    email: string;
    password: string;
    organization?: string;
  }) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [readiness, setReadiness] = useState<ReadinessResponse | null>(null);

  const refreshReadiness = useCallback(async () => {
    try {
      const data = await apiClient.getReadiness();
      setReadiness(data);
    } catch {
      setReadiness(null);
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function hydrate() {
      await refreshReadiness();
      const token = getStoredToken();
      if (!token) {
        if (active) setLoading(false);
        return;
      }
      try {
        const res = await apiClient.me();
        if (active) setUser(res.user);
      } catch {
        setStoredToken(null);
        if (active) setUser(null);
      } finally {
        if (active) setLoading(false);
      }
    }
    void hydrate();
    return () => {
      active = false;
    };
  }, [refreshReadiness]);

  const login = useCallback(async (email: string, password: string) => {
    const res = await apiClient.login({ email, password });
    setStoredToken(res.token);
    setUser(res.user);
  }, []);

  const register = useCallback(
    async (payload: { name: string; email: string; password: string; organization?: string }) => {
      const res = await apiClient.register(payload);
      setStoredToken(res.token);
      setUser(res.user);
    },
    []
  );

  const logout = useCallback(() => {
    setStoredToken(null);
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{ user, loading, readiness, refreshReadiness, login, register, logout }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
