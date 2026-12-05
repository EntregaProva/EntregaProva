import { ApiError, type ApiSession } from "../api/client.ts";
import { getDelivery, sendProof, type ProofInput } from "../api/deliveries.ts";

const LEGACY_MEDIA_ERROR = "Arquivo do comprovante não está mais disponível";
const LEGACY_STATE_ERROR = "Estado da entrega não permite novo comprovante";
export const recoverableProofFailures = new Set([LEGACY_MEDIA_ERROR, LEGACY_STATE_ERROR]);
export const otherProofMessage = "A entrega já recebeu outro comprovante. Esta foto continua salva neste dispositivo.";

export type ProofResolution = { kind: "confirmed"; photoAvailable: boolean } | { kind: "other-proof" };

export async function reconcileProof(input: ProofInput, options: {
  signal: AbortSignal;
  session: ApiSession;
  onWaking?: (waking: boolean) => void;
}): Promise<ProofResolution> {
  try {
    const response = await sendProof(input, options);
    if (response?.id !== input.deliveryId || response.status !== "COMPROVADO") {
      throw new ApiError(502, "O servidor não confirmou esta tentativa. O comprovante continua na fila.");
    }
    const proof = response.comprovante;
    return { kind: "confirmed", photoAvailable: proof?.arquivoDisponivel !== false && Boolean(proof?.arquivoUrl) };
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;

    // No contrato anterior este 410 só era emitido depois da conclusão da mesma chave.
    if (error.status === 410 && error.message === LEGACY_MEDIA_ERROR) {
      return { kind: "confirmed", photoAvailable: false };
    }
    if (error.status !== 409 || (error.code !== "ESTADO_ENTREGA_INCOMPATIVEL" &&
        (error.code !== undefined || error.message !== LEGACY_STATE_ERROR))) throw error;

    const delivery = await getDelivery(input.deliveryId, { signal: options.signal, session: options.session });
    if (delivery.id !== input.deliveryId) throw new ApiError(502, "O servidor não confirmou o estado desta entrega.");
    // Um estado avançado sem confirmação da chave pode pertencer a outro envio.
    if (delivery.status === "COMPROVADO" || delivery.status === "CONFERIDO") return { kind: "other-proof" };
    throw new ApiError(409, "A entrega mudou de estado durante o envio. A foto continua salva neste dispositivo.");
  }
}
