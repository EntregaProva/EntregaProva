import type { DocumentSnapshot } from "firebase-admin/firestore";
import type { AuthenticatedUser } from "../middlewares/auth.middleware.js";
import { HttpError } from "../utils/httpError.js";

export function authorizeDeliveryData(user: AuthenticatedUser, snapshot: DocumentSnapshot) {
  const delivery = snapshot.data();
  if (!delivery) throw new HttpError(404, "Entrega não encontrada");
  if (user.role === "driver" && delivery.driverId !== user.uid) {
    throw new HttpError(403, "Entrega não atribuída ao motorista");
  }
  return delivery;
}

export function awaitingProof(status: unknown) {
  return status === "PENDENTE" || status === "REJEITADO";
}

export function requireProofForReview(status: unknown) {
  if (status !== "COMPROVADO") throw new HttpError(409, "Entrega não está comprovada");
}
