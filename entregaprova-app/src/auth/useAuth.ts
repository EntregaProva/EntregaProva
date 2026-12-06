import { createContext, useContext } from "react";
import type { User } from "firebase/auth";
import type { AppRole, RoleSession } from "./roleSession.ts";

export interface AuthContextValue {
  user: User | null;
  role: AppRole | null;
  session: RoleSession | null;
  authIssue: string | null;
  loading: boolean;
  logoutIssue?: string;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  refreshRole: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth precisa estar dentro de <AuthProvider>");
  return ctx;
}
