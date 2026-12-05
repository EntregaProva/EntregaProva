export type AppRole = "admin" | "operator" | "driver" | "financeiro";

export interface RoleSession {
  uid: string;
  tenantId: string;
  role: AppRole;
}

export function sessionFromClaims(uid: string, claims: Record<string, unknown>): RoleSession | null {
  const { tenantId, role } = claims;
  if (role !== "admin" && role !== "operator" && role !== "driver" && role !== "financeiro") return null;
  if (typeof tenantId !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(tenantId)) return null;
  return { uid, tenantId, role };
}

const key = (project: string, uid: string) => "entregaprova:session:" + project + ":" + uid;

export function readSessionSnapshot(project: string, uid: string): RoleSession | null {
  try {
    const raw = localStorage.getItem(key(project, uid));
    const claims: unknown = raw ? JSON.parse(raw) : null;
    return claims && typeof claims === "object" ? sessionFromClaims(uid, claims as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export function writeSessionSnapshot(project: string, uid: string, session: RoleSession | null) {
  try {
    if (session) localStorage.setItem(key(project, uid), JSON.stringify({ tenantId: session.tenantId, role: session.role }));
    else localStorage.removeItem(key(project, uid));
  } catch {
    // A sessão online continua disponível se o armazenamento do navegador estiver bloqueado.
  }
}
