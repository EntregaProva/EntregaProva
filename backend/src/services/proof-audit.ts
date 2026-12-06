import { FieldValue, type DocumentReference, type Transaction } from "firebase-admin/firestore";
import type { AppDependencies } from "../dependencies.js";
import type { AuthenticatedUser } from "../middlewares/auth.middleware.js";

interface ProofEvent {
  id: string;
  action: "CAPTURADO" | "REENVIADO" | "APROVADO" | "REJEITADO";
  before: string | null;
  after: "COMPROVADO" | "CONFERIDO" | "REJEITADO";
  sha256?: string;
}

export function appendProofEvent(
  db: AppDependencies["db"], tx: Transaction, delivery: DocumentReference, user: AuthenticatedUser,
  { id, action, before, after, sha256 }: ProofEvent,
) {
  tx.create(db.doc(`${delivery.path}/eventosComprovante/${id}`), {
    acao: action, statusAnterior: before, status: after,
    autor: user.uid, papel: user.role, registradoEm: FieldValue.serverTimestamp(),
    ...(sha256 ? { sha256 } : {}),
  });
}
