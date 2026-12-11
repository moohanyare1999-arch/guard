import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { api, ApiError } from '../lib/api';
import type { Meta, User } from '../lib/api';

interface AuthContextValue {
  user: User | null;
  meta: Meta | null;
  loading: boolean;
  unreadMessages: number;
  unreadNotifications: number;
  login: (identifier: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
  refreshMeta: () => Promise<void>;
  setUser: (user: User) => void;
  setBadges: (badges: { messages?: number; notifications?: number }) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUserState] = useState<User | null>(null);
  const [meta, setMeta] = useState<Meta | null>(null);
  const [loading, setLoading] = useState(true);
  const [unreadMessages, setUnreadMessages] = useState(0);
  const [unreadNotifications, setUnreadNotifications] = useState(0);

  const refreshMeta = useCallback(async () => {
    try {
      setMeta(await api.meta());
    } catch {
      /* meta is decorative; ignore transient failures */
    }
  }, []);

  const refresh = useCallback(async () => {
    try {
      const session = await api.me();
      setUserState(session.user);
      setUnreadMessages(session.unreadMessages);
      setUnreadNotifications(session.unreadNotifications);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        setUserState(null);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshMeta();
    void refresh();
  }, [refresh, refreshMeta]);

  const login = useCallback(async (identifier: string, password: string) => {
    const result = await api.login(identifier, password);
    setUserState(result.user);
    const session = await api.me();
    setUnreadMessages(session.unreadMessages);
    setUnreadNotifications(session.unreadNotifications);
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.logout();
    } finally {
      setUserState(null);
      setUnreadMessages(0);
      setUnreadNotifications(0);
    }
  }, []);

  const setBadges = useCallback((badges: { messages?: number; notifications?: number }) => {
    if (badges.messages !== undefined) setUnreadMessages(badges.messages);
    if (badges.notifications !== undefined) setUnreadNotifications(badges.notifications);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      meta,
      loading,
      unreadMessages,
      unreadNotifications,
      login,
      logout,
      refresh,
      refreshMeta,
      setUser: setUserState,
      setBadges,
    }),
    [user, meta, loading, unreadMessages, unreadNotifications, login, logout, refresh, refreshMeta, setBadges],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}

export function isAdminRole(role: string | undefined): boolean {
  return role === 'admin' || role === 'manager';
}
