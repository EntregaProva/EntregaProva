import type { Auth } from "firebase-admin/auth";
import { HttpError } from "../utils/httpError.js";

const PAGE_SIZE = 1_000;
const RESULT_LIMIT = 20;
const SEARCH_TIMEOUT_MS = 5_000;

type DriverOption = { uid: string; nome: string | null; email: string | null };
const normalize = (value: string) => value.trim().normalize("NFC").toLowerCase();

export async function findActiveDrivers(auth: Pick<Auth, "listUsers">, tenantId: string, query: string): Promise<DriverOption[]> {
  const term = normalize(query);
  const matches: DriverOption[] = [];
  let pageToken: string | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error("Tempo limite na consulta de motoristas")), SEARCH_TIMEOUT_MS);
  });

  try {
    do {
      const page = await Promise.race([auth.listUsers(PAGE_SIZE, pageToken), timeout]);
      for (const user of page.users) {
        const claims = user.customClaims;
        if (user.disabled || claims?.tenantId !== tenantId || claims.role !== "driver") continue;
        if (term && !normalize(user.displayName ?? "").includes(term) && !normalize(user.email ?? "").includes(term)) continue;
        matches.push({ uid: user.uid, nome: user.displayName ?? null, email: user.email ?? null });
        if (matches.length === RESULT_LIMIT) return matches;
      }
      pageToken = page.pageToken;
    } while (pageToken);
    return matches;
  } catch {
    throw new HttpError(503, "Não foi possível consultar os motoristas agora.");
  } finally {
    clearTimeout(timer);
  }
}
