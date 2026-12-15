"use client";

import { createClient } from "@/lib/supabase/client";
import { Profile, UserRole } from "@/lib/supabase/types";
import type { User } from "@supabase/supabase-js";
import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import { signIn as signInUser, signUp as signUpUser, signOut as signOutUser, getCurrentUser, updateProfile as updateProfileUser } from "@/lib/services/auth-service";

export interface AuthContextType {
  user: User | null;
  profile: Profile | null;
  loading: boolean;
  signIn: (identifier: string, password: string) => Promise<{ error: Error | null; profile: Profile | null }>;
  signUp: (identifier: string, password: string, role: UserRole, fullName: string) => Promise<{ error: Error | null; needsEmailConfirmation?: boolean }>;
  signOut: () => Promise<void>;
  updateProfile: (updates: { full_name: string; phone: string }) => Promise<{ error: Error | null }>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const supabase = createClient();

  useEffect(() => {
    const initAuth = async () => {
      const { user, profile, error } = await getCurrentUser();
      if (user && !error) {
        setUser(user);
        setProfile(profile);
      }
      setLoading(false);
    };

    initAuth();

    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (_event, session) => {
      setUser(session?.user as User || null);
      if (!session?.user) {
        setProfile(null);
        setLoading(false);
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  const signIn = async (identifier: string, password: string) => {
  const { user, error } = await signInUser(identifier, password);
  if (error || !user) return { error: error || new Error("Authentication failed."), profile: null };

  const { profile, error: profileError } = await getCurrentUser();
  if (profileError || !profile) {
    return {
      error: profileError || new Error("Your account is missing a profile. Please contact the administrator."),
      profile: null,
    };
  }
  if (profile) {
    setUser(user);
    setProfile(profile);
  }
  return { error: null, profile };
};

  const signUp = async (identifier: string, password: string, role: UserRole, fullName: string) => {
  const { user, error, needsEmailConfirmation } = await signUpUser(identifier, password, role, fullName);
  if (!error && user) {
    const { profile } = await getCurrentUser();
    setUser(user);
    setProfile(profile);
  }
  return { error: error || null, needsEmailConfirmation };
};

  const updateProfile = async (updates: { full_name: string; phone: string }) => {
  if (!user) return { error: new Error("Not signed in") };
  const { profile: updated, user: updatedUser, error } = await updateProfileUser(updates);
  if (!error && updated) {
    setProfile(updated);
    if (updatedUser) setUser(updatedUser);
  }
  return { error };
};

  const signOut = async () => {
  await signOutUser();
  setUser(null);
  setProfile(null);
};

  return (
    <AuthContext.Provider value={{ user, profile, loading, signIn, signUp, signOut, updateProfile }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within AuthProvider");
  return context;
}

export { type UserRole };
export type { Profile };
