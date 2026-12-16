import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { api, post, setToken } from "./api";

export type Role = "admin" | "security" | "finops" | "developer";
export type User = { sub: string; name: string; role: Role };

const Ctx = createContext<{ user: User | null; login: (u: string) => Promise<void>; logout: () => void; ready: boolean }>(null as any);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    api<User>("/auth/me").then(setUser).catch(() => setToken(null)).finally(() => setReady(true));
  }, []);
  const login = async (u: string) => {
    const r = await post<{ access_token: string; user: User }>("/auth/dev-token", { user: u });
    setToken(r.access_token);
    setUser(r.user);
  };
  const logout = () => { setToken(null); setUser(null); };
  return <Ctx.Provider value={{ user, login, logout, ready }}>{children}</Ctx.Provider>;
}

export const useAuth = () => useContext(Ctx);

// What each role may open. The backend enforces the same rules - this only shapes navigation.
export const ACCESS: Record<string, Role[]> = {
  dashboard: ["admin", "security", "finops", "developer"],
  traffic: ["admin", "security", "finops"],
  playground: ["admin", "security", "developer"],
  models: ["admin", "security", "developer"],
  policies: ["admin", "security"],
  tenants: ["admin", "finops", "developer"],
  audit: ["admin", "security", "finops"],
  finops: ["admin", "finops"],
  benchmarks: ["admin", "security", "developer"],
  settings: ["admin", "security"],
};
export const can = (u: User | null, page: string) => !!u && ACCESS[page]?.includes(u.role);
export const is = (u: User | null, ...roles: Role[]) => !!u && roles.includes(u.role);
