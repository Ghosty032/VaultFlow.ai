'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  type User,
  exchangeGoogleCredential,
  getAuthToken,
  getCurrentUser,
  onLoginRejected,
  revokeLogin,
  setAuthToken,
} from '@/lib/api';
import { useUploadStore } from '@/lib/store';

interface AuthContextType {
  user: User | null;
  loading: boolean;
  /** Whether the last login ran out, rather than being signed out of */
  expired: boolean;
  signIn: (googleCredential: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [expired, setExpired] = useState(false);

  useEffect(
    () =>
      onLoginRejected(() => {
        setAuthToken(null);
        setUser(null);
        setExpired(true);
      }),
    []
  );

  // Restore the previous login, if there is one
  useEffect(() => {
    if (!getAuthToken()) {
      setLoading(false);
      return;
    }
    getCurrentUser()
      .then(setUser)
      .catch(() => {
        // A rejected login is dealt with above. If the server is unreachable, keep the token for next time.
      })
      .finally(() => setLoading(false));
  }, []);

  const signIn = useCallback(async (googleCredential: string) => {
    const { token, user } = await exchangeGoogleCredential(googleCredential);
    setAuthToken(token);
    setUser(user);
    setExpired(false);
  }, []);

  const signOut = useCallback(async () => {
    try {
      await revokeLogin();
    } catch (err) {
      console.error('Error signing out:', err);
    }
    setAuthToken(null);
    setUser(null);
    // The queue may belong to a private roadmap that can't be added to any more
    useUploadStore.getState().clearAll();
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, expired, signIn, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
