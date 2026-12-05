import { apiFetch, type ApiSession } from "./client.ts";

export type DeliveryStatus = "PENDENTE" | "COMPROVADO" | "CONFERIDO" | "REJEITADO";
const DELIVERY_STATUSES: readonly DeliveryStatus[] = ["PENDENTE", "COMPROVADO", "CONFERIDO", "REJEITADO"];

export interface DeliverySummary {
  total: number;
  porStatus: Record<DeliveryStatus, number>;
}

export function getDeliverySummary() {
  return apiFetch<DeliverySummary>("/entregas/resumo");
}

type ProofFileStatus = "DISPONIVEL" | "SEM_ARQUIVO" | "ARQUIVO_AUSENTE" | "STORAGE_INDISPONIVEL";

export interface Proof {
  photoUrl?: string;
  fileStatus: ProofFileStatus;
  receiverName: string;
  capturedAt: string;
  expiresAt?: string;
}

export interface Delivery {
  id: string;
  invoiceNumber: string;
  accessKey: string;
  recipient: string;
  status: DeliveryStatus;
  createdAt: string;
  proof?: Proof;
  rejectionReason?: string;
}

interface BackendProof {
  statusArquivo?: ProofFileStatus;
  arquivoDisponivel?: boolean;
  arquivoUrl?: string | null;
  expiraEm?: string | null;
  recebedorNome?: string;
  dataHoraEntrega?: string;
}

interface BackendDelivery {
  id?: string;
  numeroNF?: string;
  chaveNFe?: string;
  destinatario?: string;
  status?: string;
  criadoEm?: string;
  comprovante?: BackendProof;
  motivoRejeicao?: string;
  conferencia?: { motivoRejeicao?: string | null } | null;
}

function adaptDelivery(raw: BackendDelivery): Delivery {
  const proof = raw.comprovante;
  const photoUrl = proof?.arquivoDisponivel === false ? undefined : proof?.arquivoUrl || undefined;
  const status = (raw.status ?? "PENDENTE").trim().toUpperCase();
  if (!DELIVERY_STATUSES.includes(status as DeliveryStatus)) {
    throw new Error(`A API retornou um status de entrega desconhecido: ${raw.status ?? "vazio"}.`);
  }
  return {
    id: raw.id ?? raw.chaveNFe ?? "",
    invoiceNumber: raw.numeroNF ?? "",
    accessKey: raw.chaveNFe ?? "",
    recipient: raw.destinatario ?? "",
    status: status as DeliveryStatus,
    createdAt: raw.criadoEm ?? "",
    ...(status === "REJEITADO" && (raw.motivoRejeicao || raw.conferencia?.motivoRejeicao)
      ? { rejectionReason: raw.motivoRejeicao || raw.conferencia?.motivoRejeicao || undefined } : {}),
    ...(proof ? {
      proof: {
        photoUrl,
        fileStatus: proof.statusArquivo ?? (photoUrl ? "DISPONIVEL" : proof.arquivoDisponivel === false ? "ARQUIVO_AUSENTE" : "SEM_ARQUIVO"),
        receiverName: proof.recebedorNome ?? "",
        capturedAt: proof.dataHoraEntrega ?? "",
        expiresAt: proof.expiraEm ?? undefined,
      },
    } : {}),
  };
}

export async function listDeliveries(cursor: string | null, status?: DeliveryStatus) {
  const params = new URLSearchParams();
  if (cursor) params.set("cursor", cursor);
  if (status) params.set("status", status);
  const query = params.toString();
  const page = await apiFetch<{ itens: BackendDelivery[]; proximoCursor: string | null }>(
    query ? `/deliveries?${query}` : "/deliveries",
  );
  return { items: page.itens.map(adaptDelivery), nextCursor: page.proximoCursor };
}

export async function getDelivery(id: string, options?: { signal?: AbortSignal; session?: ApiSession }): Promise<Delivery> {
  const path = `/deliveries/${encodeURIComponent(id)}`;
  const raw = options
    ? await apiFetch<BackendDelivery>(path, { signal: options.signal }, { session: options.session })
    : await apiFetch<BackendDelivery>(path);
  return adaptDelivery(raw);
}

export async function importXml(file: File, driverId: string): Promise<Delivery> {
  const xmlContent = await file.text();
  const raw = await apiFetch<BackendDelivery>("/deliveries/xml", {
    method: "POST",
    // O contrato é JSON; o XML vai como texto em xmlContent para o backend analisar.
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ xmlContent, driverId }),
  });
  return adaptDelivery(raw);
}

export interface ProofInput {
  deliveryId: string;
  photo: File;
  receiverName: string;
  capturedAt: string;
  idempotencyKey: string;
}

export interface ProofSubmissionResult {
  id: string;
  status: DeliveryStatus;
  message: string;
  comprovante: BackendProof;
}

export function sendProof(input: ProofInput, options: {
  signal?: AbortSignal;
  onWaking?: (waking: boolean) => void;
  session?: ApiSession;
} = {}): Promise<ProofSubmissionResult> {
  const body = new FormData();
  body.append("file", input.photo);
  body.append("recebedorNome", input.receiverName);
  body.append("dataHoraEntrega", input.capturedAt);
  return apiFetch<ProofSubmissionResult>(`/deliveries/${encodeURIComponent(input.deliveryId)}/proof`, {
    method: "POST",
    body,
    headers: { "Idempotency-Key": input.idempotencyKey },
    signal: options.signal,
  }, { retryProof: true, onWaking: options.onWaking, session: options.session });
}

export type ReviewDecision = "approved" | "rejected";

export function submitReview(input: { deliveryId: string; decision: ReviewDecision; reason?: string }): Promise<void> {
  return apiFetch<void>(`/deliveries/${encodeURIComponent(input.deliveryId)}/check`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      aprovado: input.decision === "approved",
      ...(input.decision === "rejected" ? { motivoRejeicao: input.reason } : {}),
    }),
  });
}
