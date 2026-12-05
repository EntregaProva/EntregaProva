export type DeliveryStatus = "PENDENTE" | "COMPROVADO" | "CONFERIDO" | "REJEITADO";

export interface Delivery {
  id: string;
  numeroNF?: string | null;
  chaveNFe: string;
  identificacaoDocumento?: string;
  destinatario?: string | null;
  emitente?: string | null;
  valorTotal?: number | null;
  status: DeliveryStatus;
  criadoEm: string;
  motivoRejeicao?: string;
  conferencia?: { motivoRejeicao?: string | null } | null;
  comprovante?: {
    arquivoUrl?: string | null;
    recebedorNome?: string;
    dataHoraEntrega?: string;
    statusArquivo?: "DISPONIVEL" | "SEM_ARQUIVO" | "ARQUIVO_AUSENTE" | "STORAGE_INDISPONIVEL";
  };
}

export function rejectionReason(delivery: Pick<Delivery, "status" | "motivoRejeicao" | "conferencia">) {
  if (delivery.status !== "REJEITADO") return undefined;
  return delivery.conferencia?.motivoRejeicao || delivery.motivoRejeicao;
}

export function deliveryTitle(delivery: Pick<Delivery, "chaveNFe" | "numeroNF" | "identificacaoDocumento">) {
  return delivery.chaveNFe
    ? `NF-e ${delivery.numeroNF || delivery.chaveNFe.slice(-8)}`
    : delivery.identificacaoDocumento || "Canhoto avulso";
}

const searchText = (value: string) => value.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("pt-BR").trim();

export function searchDeliveries(deliveries: Delivery[], value: string) {
  const query = searchText(value);
  if (!query) return deliveries;
  return deliveries.filter(delivery =>
    [deliveryTitle(delivery), delivery.chaveNFe, delivery.destinatario, delivery.emitente, delivery.identificacaoDocumento]
      .some(field => field && searchText(field).includes(query)));
}

export function deliveryListPath(cursor: string | null, status?: DeliveryStatus) {
  const params = new URLSearchParams();
  if (cursor) params.set("cursor", cursor);
  if (status) params.set("status", status);
  return params.size ? `/deliveries?${params.toString()}` : "/deliveries";
}

export function isProofSizeAllowed(bytes: number) {
  return bytes > 0 && bytes <= 300_000;
}

export class ApiError extends Error {
  readonly retrySameProof: boolean;

  constructor(message: string, retrySameProof = false) {
    super(message);
    this.retrySameProof = retrySameProof;
  }
}

export function apiResponseError(status: number, body: { error?: unknown; code?: unknown } | null) {
  if (status === 401) return new ApiError("Sua sessão expirou. Saia e entre novamente.");
  if (status === 403) return new ApiError("Você não tem acesso a esta entrega.");
  if (status === 413) return new ApiError("A foto ultrapassa o limite de 300 KB.");
  if (status === 409 && body?.code === "UPLOAD_EM_ANDAMENTO") {
    return new ApiError("O envio ainda está em andamento. Aguarde um momento e toque em Tentar novamente.", true);
  }
  if (status === 409 && body?.code === "RESERVA_UPLOAD_ALTERADA") {
    return new ApiError("A reserva do envio mudou. Toque em Tentar novamente para reenviar o mesmo comprovante.", true);
  }
  if (status < 500 && typeof body?.error === "string") return new ApiError(body.error);
  return new ApiError("Não foi possível concluir a solicitação. Tente novamente.", status >= 500);
}

export function proofAttempt(previous: { receiver: string; key: string } | null, receiver: string, createKey: () => string) {
  return previous?.receiver === receiver ? previous : { receiver, key: createKey() };
}
