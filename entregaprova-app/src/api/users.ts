import { ApiError, apiFetch } from "./client.ts";

export type RegistrationRole = "operator" | "driver" | "financeiro";

export type RegistrationResult = { codigo: string; expiraEm: string } | { uid: string; role: RegistrationRole };

export interface DriverOption {
  uid: string;
  nome: string | null;
  email: string | null;
}

export async function searchDrivers(query: string, signal: AbortSignal): Promise<DriverOption[]> {
  const params = new URLSearchParams({ q: query.trim() });
  const result = await apiFetch<{ itens: DriverOption[] }>(`/usuarios/motoristas?${params}`, { signal, cache: "no-store" });
  if (!Array.isArray(result?.itens)) throw new ApiError(502, "A resposta da busca de motoristas veio em um formato inválido.");
  const { itens } = result;
  return itens;
}

export function registerUser(email: string, role: RegistrationRole) {
  return apiFetch<RegistrationResult>("/usuarios", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, role }),
  });
}

export function acceptInvitation(codigo: string) {
  return apiFetch<void>("/convites/aceitar", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ codigo }),
  });
}
