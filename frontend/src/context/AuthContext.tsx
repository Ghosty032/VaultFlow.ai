'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  type User,
  exchangeGoogleCredential,
  getAuthToken,
  getCurrentUser,
  revokeLogin,
  setAuthToken,
} from '@/lib/api';
import { useUploadStore } from '@/lib/store';

interface AuthContextType {
  user: User | null;
  loading: boolean;
  signIn: (googleCredential: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  // Restore the previous login, if there is one
  useEffect(() => {
    if (!getAuthToken()) {
      setLoading(false);
      return;
    }
    getCurrentUser()
      .then(setUser)
      .catch((err) => {
        // Forget the token only if it was rejected, not if the server is unreachable
        if (err?.response?.status === 401) setAuthToken(null);
      })
      .finally(() => setLoading(false));
  }, []);

  const signIn = useCallback(async (googleCredential: string) => {
    const { token, user } = await exchangeGoogleCredential(googleCredential);
    setAuthToken(token);
    setUser(user);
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
    <AuthContext.Provider value={{ user, loading, signIn, signOut }}>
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
