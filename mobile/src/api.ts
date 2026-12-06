import { fetch } from "expo/fetch";
import type { User } from "@firebase/auth";
import { ApiError, apiResponseError, deliveryListPath, type Delivery, type DeliveryStatus } from "./delivery-contract";
import { withTimeout } from "./timeout";
import { documentFields, type StandaloneFields } from "./standalone-receipt";
import type { components } from "./api-schema";

export type { Delivery, DeliveryStatus } from "./delivery-contract";

const apiBase = (process.env.EXPO_PUBLIC_API_URL || "https://entregaprova.onrender.com").replace(/\/$/, "");

export function canCapture(delivery: Delivery) {
  return delivery.status === "PENDENTE" || delivery.status === "REJEITADO";
}

async function request<T>(user: User, path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  headers.set("Authorization", `Bearer ${await user.getIdToken()}`);
  return withTimeout(async signal => {
    const response = await fetch(`${apiBase}/api/v1${path}`, { ...init, headers, signal });
    if (!response.ok) {
      const body = await response.json().catch(() => null) as { error?: unknown; code?: unknown } | null;
      throw apiResponseError(response.status, body);
    }
    return await response.json() as T;
  }, 30_000, init?.signal ?? undefined);
}

export function messageFor(error: unknown) {
  return error instanceof ApiError ? error.message : "Não foi possível conectar à API. Verifique sua conexão e tente novamente.";
}

export function pingApi(parent: AbortSignal) {
  return withTimeout(async signal => {
    const response = await fetch(`${apiBase}/api/v1/health`, { signal });
    return response.ok && (await response.json() as { status?: string }).status === "ok";
  }, 7_000, parent);
}

export function listDeliveries(user: User, cursor: string | null, signal?: AbortSignal, status?: DeliveryStatus) {
  return request<{ itens: Delivery[]; proximoCursor: string | null }>(user, deliveryListPath(cursor, status), { signal });
}

export function getDelivery(user: User, id: string, signal?: AbortSignal) {
  return request<Delivery>(user, `/deliveries/${encodeURIComponent(id)}`, { signal });
}

export type AccountDeletion = components["schemas"]["AccountDeletion"];

export function accountDeletion(user: User, confirm = false) {
  return request<AccountDeletion | null>(user, "/conta/exclusao", confirm ? {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ confirmar: true }),
  } : undefined);
}

export function sendProof(user: User, attempt: {
  deliveryId: string;
  photo: Blob;
  receiver: string;
  capturedAt: string;
  key: string;
}, signal?: AbortSignal) {
  const body = new FormData();
  body.append("file", attempt.photo, "canhoto.jpg");
  body.append("recebedorNome", attempt.receiver);
  body.append("dataHoraEntrega", attempt.capturedAt);
  return request<components["schemas"]["ProofSubmission"]>(user, `/deliveries/${encodeURIComponent(attempt.deliveryId)}/proof`, {
    method: "POST",
    headers: { "Idempotency-Key": attempt.key },
    body,
    signal,
  });
}

export function sendStandaloneProof(user: User, attempt: StandaloneFields & { photo: Blob; key: string }, signal?: AbortSignal) {
  const body = new FormData();
  const document = documentFields(attempt.document);
  body.append("file", attempt.photo, "canhoto.jpg");
  body.append("recebedorNome", attempt.receiver);
  body.append("dataHoraEntrega", attempt.capturedAt);
  for (const [field, value] of Object.entries(document)) body.append(field, value);
  if (attempt.recipient) body.append("destinatario", attempt.recipient);
  return request<{ id: string; status: "COMPROVADO"; comprovante: Delivery["comprovante"] }>(user, "/deliveries/proofs", {
    method: "POST", headers: { "Idempotency-Key": attempt.key }, body, signal,
  });
}
