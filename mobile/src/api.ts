import { fetch } from "expo/fetch";
import type { User } from "@firebase/auth";
import { withTimeout } from "./timeout";

const apiBase = (process.env.EXPO_PUBLIC_API_URL || "https://entregaprova.onrender.com").replace(/\/$/, "");

export type DeliveryStatus = "PENDENTE" | "COMPROVADO" | "CONFERIDO" | "REJEITADO";

export interface Delivery {
  id: string;
  numeroNF?: string;
  chaveNFe: string;
  destinatario?: string;
  status: DeliveryStatus;
  criadoEm: string;
  motivoRejeicao?: string;
  comprovante?: {
    arquivoUrl?: string | null;
    recebedorNome?: string;
    dataHoraEntrega?: string;
  };
}

export function canCapture(delivery: Delivery) {
  return delivery.status === "PENDENTE" || delivery.status === "REJEITADO";
}

class ApiError extends Error {}

async function request<T>(user: User, path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  headers.set("Authorization", `Bearer ${await user.getIdToken()}`);
  return withTimeout(async signal => {
    const response = await fetch(`${apiBase}/api/v1${path}`, { ...init, headers, signal });
    if (!response.ok) {
      if (response.status === 401) throw new ApiError("Sua sessão expirou. Saia e entre novamente.");
      if (response.status === 403) throw new ApiError("Você não tem acesso a esta entrega.");
      if (response.status === 413) throw new ApiError("A foto ultrapassa o limite de 300 KB.");
      const body = await response.json().catch(() => null) as { error?: unknown } | null;
      if (response.status < 500 && typeof body?.error === "string") throw new ApiError(body.error);
      throw new ApiError("Não foi possível concluir a solicitação. Tente novamente.");
    }
    return await response.json() as T;
  }, 30_000, init?.signal ?? undefined);
}

export function messageFor(error: unknown) {
  return error instanceof ApiError ? error.message : "Não foi possível conectar à API. Verifique sua conexão e tente novamente.";
}

export function listDeliveries(user: User, cursor: string | null, signal?: AbortSignal) {
  const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : "";
  return request<{ itens: Delivery[]; proximoCursor: string | null }>(user, `/deliveries${query}`, { signal });
}

export function getDelivery(user: User, id: string, signal?: AbortSignal) {
  return request<Delivery>(user, `/deliveries/${encodeURIComponent(id)}`, { signal });
}

export function sendProof(user: User, attempt: {
  deliveryId: string;
  photo: Blob;
  receiver: string;
  capturedAt: string;
  key: string;
}) {
  const body = new FormData();
  body.append("file", attempt.photo, "canhoto.jpg");
  body.append("recebedorNome", attempt.receiver);
  body.append("dataHoraEntrega", attempt.capturedAt);
  return request(user, `/deliveries/${encodeURIComponent(attempt.deliveryId)}/proof`, {
    method: "POST",
    headers: { "Idempotency-Key": attempt.key },
    body,
  });
}
