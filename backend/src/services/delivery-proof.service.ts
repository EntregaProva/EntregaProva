import { createHash, randomUUID } from "node:crypto";
import type { AppDependencies } from "../dependencies.js";
import type { AuthenticatedUser } from "../middlewares/auth.middleware.js";
import { HttpError } from "../utils/httpError.js";
import { authorizeDeliveryData, awaitingProof } from "./delivery-state.js";
import { appendProofEvent } from "./proof-audit.js";

const LEASE_MS = 60_000;

export interface StandaloneProofFields {
  chaveNFe: string | null;
  identificacaoDocumento: string | null;
  destinatario: string | null;
}

interface ProofInput {
  key: string;
  user: AuthenticatedUser;
  file: { mimetype: string; buffer: Buffer };
  recebedorNome: string;
  dataHoraEntrega: string;
}

type DeliveryTarget = { deliveryId: string; fields?: never } | { fields: StandaloneProofFields; deliveryId?: never };

export async function registerProof(
  deps: Pick<AppDependencies, "db" | "proofStorage">,
  { key, user, file, recebedorNome, dataHoraEntrega, fields, deliveryId }: ProofInput & DeliveryTarget,
) {
  const { tenantId, uid } = user;
  const idemRef = deps.db.doc(`tenants/${tenantId}/idempotency/${key}`);
  const proposedId = fields ? fields.chaveNFe ?? `avulso_${randomUUID()}` : deliveryId;
  const linkedRef = fields ? null : deps.db.doc(`tenants/${tenantId}/deliveries/${proposedId}`);
  const receiver = recebedorNome.trim();
  const hashFor = (name: string) => createHash("sha256").update(JSON.stringify(fields
    ? ["avulso", uid, name, dataHoraEntrega, file.mimetype, fields]
    : [proposedId, uid, name, dataHoraEntrega, file.mimetype])).update(file.buffer).digest("hex");
  const fingerprint = hashFor(receiver);
  const owner = randomUUID();
  const reserved = await deps.db.runTransaction(async tx => {
    const linked = linkedRef ? authorizeDeliveryData(user, await tx.get(linkedRef)) : null;
    const previous = (await tx.get(idemRef)).data();
    if (previous && previous.fingerprint !== fingerprint &&
        (fields || receiver === recebedorNome || previous.fingerprint !== hashFor(recebedorNome))) {
      throw new HttpError(409, "Idempotency-Key já usada para outra operação");
    }
    const id = fields ? previous?.deliveryId ?? proposedId : proposedId;
    const ref = linkedRef ?? deps.db.doc(`tenants/${tenantId}/deliveries/${id}`);
    const snapshot = fields ? await tx.get(ref) : null;
    const delivery = snapshot?.exists ? authorizeDeliveryData(user, snapshot) : linked;
    if (previous?.state === "completed") return { completed: true, proof: previous.proof, ref, id };
    if (previous?.leaseUntil > Date.now() || delivery?.uploadLease?.leaseUntil > Date.now()) {
      throw new HttpError(409, "Upload em andamento; repita a mesma chave após a conclusão", "UPLOAD_EM_ANDAMENTO");
    }
    if (delivery && !awaitingProof(delivery.status)) {
      throw new HttpError(409, "Estado da entrega não permite novo comprovante", "ESTADO_ENTREGA_INCOMPATIVEL");
    }
    const leaseUntil = Date.now() + LEASE_MS;
    const reservedFingerprint = previous?.fingerprint ?? fingerprint;
    tx.set(idemRef, { state: "pending", fingerprint: reservedFingerprint, owner, leaseUntil,
      ...(fields ? { deliveryId: id } : {}) });
    if (delivery) tx.update(ref, { uploadLease: { owner, leaseUntil } });
    return { completed: false, proof: null, ref, id, reservedFingerprint, existed: Boolean(delivery) };
  });
  const { ref, id } = reserved;
  let proof = reserved.proof;
  if (!reserved.completed) {
    const arquivoPath = `tenants/${tenantId}/deliveries/${id}/proofs/${reserved.reservedFingerprint}`;
    try {
      // Outside Firestore callbacks: retries must not repeat side effects.
      await deps.proofStorage.uploadIfAbsent(arquivoPath, file.buffer, file.mimetype);
      proof = {
        recebedorNome: receiver, dataHoraEntrega, arquivoPath,
        sha256: createHash("sha256").update(file.buffer).digest("hex"),
        tipoArquivo: file.mimetype,
        enviadoEm: new Date().toISOString(), motoristaId: uid,
        ...(fields?.identificacaoDocumento ? { identificacaoDocumento: fields.identificacaoDocumento } : {}),
        ...(fields?.destinatario ? { destinatarioInformado: fields.destinatario } : {}),
      };
      await deps.db.runTransaction(async tx => {
        const snapshot = await tx.get(ref);
        const delivery = reserved.existed || snapshot.exists ? authorizeDeliveryData(user, snapshot) : null;
        const operation = (await tx.get(idemRef)).data();
        if (fields && !reserved.existed && delivery && !awaitingProof(delivery.status)) {
          throw new HttpError(409, "Estado da entrega não permite novo comprovante", "ESTADO_ENTREGA_INCOMPATIVEL");
        }
        if (operation?.owner !== owner || Boolean(delivery) !== reserved.existed ||
            (delivery && (delivery.uploadLease?.owner !== owner || !awaitingProof(delivery.status)))) {
          throw new HttpError(409, "Reserva de upload alterada; repita a mesma chave", "RESERVA_UPLOAD_ALTERADA");
        }
        const update = { status: "COMPROVADO", comprovante: proof, conferencia: null, uploadLease: null };
        if (fields && !reserved.existed) {
          const { chaveNFe, identificacaoDocumento, destinatario } = fields;
          const numeroNF = chaveNFe ? String(Number(chaveNFe.slice(25, 34))) : null;
          tx.create(ref, { ...update, tenantId, driverId: uid, criadoPor: uid, criadoEm: proof.enviadoEm,
            chaveNFe: chaveNFe ?? "", identificacaoDocumento, numeroNF, destinatario, aguardaXml: Boolean(chaveNFe) });
        } else {
          tx.update(ref, update);
        }
        appendProofEvent(deps.db, tx, ref, user, {
          id: owner, action: delivery?.status === "REJEITADO" ? "REENVIADO" : "CAPTURADO",
          before: delivery?.status ?? null, after: "COMPROVADO", sha256: proof.sha256,
        });
        tx.set(idemRef, {
          state: "completed", fingerprint: reserved.reservedFingerprint, proof, completedAt: new Date().toISOString(),
          ...(fields ? { deliveryId: id } : {}),
        });
      });
    } catch (error) {
      await deps.db.runTransaction(async tx => {
        const delivery = (await tx.get(ref)).data();
        const operation = (await tx.get(idemRef)).data();
        if (delivery?.uploadLease?.owner === owner) tx.update(ref, { uploadLease: null });
        if (operation?.state === "pending" && operation.owner === owner) {
          tx.update(idemRef, { owner: null, leaseUntil: 0 });
        }
      }).catch(() => undefined);
      throw error;
    }
  }
  return { id, proof };
}
