import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { auth, logOutFirebase, signInWithGoogle } from '../lib/firebase';
import { api, extractErrorMessage, setInMemoryAuthToken } from '../services/api';
import type { AuthUser } from '../types/smartdine';

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  darkMode: boolean;
  toggleDarkMode: () => void;
  loginWithGoogle: () => Promise<AuthUser>;
  loginWithPassword: (email: string, password: string) => Promise<AuthUser>;
  claimInitialAdmin: (params: {
    name: string;
    email: string;
    password: string;
    passcode?: string;
  }) => Promise<AuthUser>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('smartdine_theme') === 'dark';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      window.localStorage.setItem('smartdine_theme', darkMode ? 'dark' : 'light');
    } catch {
      // Ignore storage failures
    }
  }, [darkMode]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (fbUser) {
        try {
          setInMemoryAuthToken(null);
          const { data } = await api.get<{ user: AuthUser }>('/auth/me');
          setUser(data.user);
        } catch {
          setUser(null);
        }
      }
      setLoading(false);
    });
    return () => unsub();
  }, []);

  const toggleDarkMode = useCallback(() => {
    setDarkMode((prev) => !prev);
  }, []);

  const loginWithGoogle = useCallback(async () => {
    setInMemoryAuthToken(null);
    await signInWithGoogle();
    const { data } = await api.get<{ user: AuthUser }>('/auth/me');
    setUser(data.user);
    return data.user;
  }, []);

  const loginWithPassword = useCallback(async (email: string, password: string) => {
    try {
      const { data } = await api.post<{ token: string; user: AuthUser }>('/auth/login', {
        email,
        password,
      });
      setInMemoryAuthToken(data.token);
      setUser(data.user);
      return data.user;
    } catch (err) {
      throw new Error(extractErrorMessage(err, 'Invalid credentials.'));
    }
  }, []);

  const claimInitialAdmin = useCallback(
    async (params: { name: string; email: string; password: string; passcode?: string }) => {
      try {
        const { data } = await api.post<{ token: string; user: AuthUser }>(
          '/auth/bootstrap-admin',
          params,
        );
        setInMemoryAuthToken(data.token);
        setUser(data.user);
        return data.user;
      } catch (err) {
        throw new Error(extractErrorMessage(err, 'Unable to create admin account.'));
      }
    },
    [],
  );

  const logout = useCallback(async () => {
    setInMemoryAuthToken(null);
    setUser(null);
    try {
      await logOutFirebase();
    } catch {
      // Ignore if not signed in via Firebase
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        darkMode,
        toggleDarkMode,
        loginWithGoogle,
        loginWithPassword,
        claimInitialAdmin,
        logout,
      }}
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
