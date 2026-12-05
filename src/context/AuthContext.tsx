import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import { auth, googleAuthProvider } from '../lib/firebase';
import { apiRequest, setAuthToken } from '../lib/api';
import type { Business, UserProfile } from '../types/bookeasy';

interface AuthContextValue {
  profile: UserProfile | null;
  businesses: Business[];
  activeBusiness: Business | null;
  loading: boolean;
  setActiveBusinessId: (id: string) => void;
  loginWithEmail: (email: string, password: string) => Promise<{ businesses: Business[]; profile: UserProfile }>;
  registerWithEmail: (input: {
    fullName: string;
    email: string;
    password: string;
    phone?: string;
  }) => Promise<{ businesses: Business[]; profile: UserProfile }>;
  loginWithGoogle: () => Promise<{ businesses: Business[]; profile: UserProfile }>;
  logout: () => Promise<void>;
  refreshSession: () => Promise<void>;
  appendBusiness: (biz: Business) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [activeBusinessId, setActiveBusinessIdState] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [isLocalAuth, setIsLocalAuth] = useState<boolean>(false);

  const syncFromMe = useCallback(async (token: string) => {
    setAuthToken(token);
    const data = await apiRequest<{ profile: UserProfile; businesses: Business[] }>('/api/auth/me', {
      token,
    });
    setProfile(data.profile);
    setBusinesses(data.businesses);
    setActiveBusinessIdState((prev) => {
      if (prev && data.businesses.some((b) => b.id === prev)) return prev;
      return data.businesses[0]?.id ?? null;
    });
    return data;
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      if (isLocalAuth) {
        setLoading(false);
        return;
      }
      if (firebaseUser) {
        try {
          const idToken = await firebaseUser.getIdToken();
          await syncFromMe(idToken);
        } catch (err) {
          console.error('Failed to sync Firebase user:', err);
          setAuthToken(null);
          setProfile(null);
          setBusinesses([]);
        }
      } else {
        // Restore secure HttpOnly cookie session if present (survives page reloads without localStorage)
        try {
          const data = await apiRequest<{
            authenticated: boolean;
            profile: UserProfile | null;
            businesses: Business[];
          }>('/api/auth/session', {
            token: null,
          });
          if (data.authenticated && data.profile) {
            setIsLocalAuth(true);
            setProfile(data.profile);
            setBusinesses(data.businesses);
            setActiveBusinessIdState((prev) => {
              if (prev && data.businesses.some((b) => b.id === prev)) return prev;
              return data.businesses[0]?.id ?? null;
            });
          } else {
            setAuthToken(null);
            setProfile(null);
            setBusinesses([]);
          }
        } catch {
          setAuthToken(null);
          setProfile(null);
          setBusinesses([]);
        }
      }
      setLoading(false);
    });
    return () => unsub();
  }, [isLocalAuth, syncFromMe]);

  const loginWithEmail = async (email: string, password: string) => {
    const res = await apiRequest<{ token: string; profile: UserProfile; businesses: Business[] }>(
      '/api/auth/login',
      { method: 'POST', body: { email, password }, token: null }
    );
    setIsLocalAuth(true);
    setAuthToken(res.token);
    setProfile(res.profile);
    setBusinesses(res.businesses);
    setActiveBusinessIdState(res.businesses[0]?.id ?? null);
    return { businesses: res.businesses, profile: res.profile };
  };

  const registerWithEmail = async (input: {
    fullName: string;
    email: string;
    password: string;
    phone?: string;
  }) => {
    const res = await apiRequest<{ token: string; profile: UserProfile; businesses: Business[] }>(
      '/api/auth/register',
      { method: 'POST', body: input, token: null }
    );
    setIsLocalAuth(true);
    setAuthToken(res.token);
    setProfile(res.profile);
    setBusinesses(res.businesses);
    setActiveBusinessIdState(res.businesses[0]?.id ?? null);
    return { businesses: res.businesses, profile: res.profile };
  };

  const loginWithGoogle = async () => {
    const cred = await signInWithPopup(auth, googleAuthProvider);
    const idToken = await cred.user.getIdToken();
    setIsLocalAuth(false);
    return syncFromMe(idToken);
  };

  const logout = async () => {
    setIsLocalAuth(false);
    setAuthToken(null);
    setProfile(null);
    setBusinesses([]);
    setActiveBusinessIdState(null);
    try {
      await apiRequest('/api/auth/logout', { method: 'POST', token: null });
    } catch {
      // Ignore network errors during logout
    }
    try {
      await signOut(auth);
    } catch {
      // Ignore if not signed in via Firebase
    }
  };

  const refreshSession = useCallback(async () => {
    const data = await apiRequest<{ profile: UserProfile; businesses: Business[] }>('/api/auth/me');
    setProfile(data.profile);
    setBusinesses(data.businesses);
    setActiveBusinessIdState((prev) => {
      if (prev && data.businesses.some((b) => b.id === prev)) return prev;
      return data.businesses[0]?.id ?? null;
    });
  }, []);

  const appendBusiness = (biz: Business) => {
    setBusinesses((prev) => [biz, ...prev.filter((b) => b.id !== biz.id)]);
    setActiveBusinessIdState(biz.id);
  };

  const activeBusiness = businesses.find((b) => b.id === activeBusinessId) ?? businesses[0] ?? null;

  return (
    <AuthContext.Provider
      value={{
        profile,
        businesses,
        activeBusiness,
        loading,
        setActiveBusinessId: setActiveBusinessIdState,
        loginWithEmail,
        registerWithEmail,
        loginWithGoogle,
        logout,
        refreshSession,
        appendBusiness,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
