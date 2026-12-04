import { createHash, randomUUID } from "node:crypto";
import { Request, RequestHandler } from "express";
import { DocumentData, DocumentSnapshot } from "firebase-admin/firestore";
import { AppDependencies } from "../dependencies.js";
import { parseNFeXML } from "../utils/xmlParser.js";
import { HttpError } from "../utils/httpError.js";
import { listTenantDeliveries } from "../services/delivery-list.service.js";
import { listTenantPendingDeliveries } from "../services/delivery-aging.service.js";
import { ProofObjectMissingError } from "../services/proof-storage.js";
import { hasValidProofSignature } from "../utils/proofFile.js";

const LEASE_MS = 60_000;
export const SIGNED_URL_MS = 15 * 60 * 1000;
const text = (value: unknown, max = 200): value is string =>
  typeof value === "string" && value.trim().length > 0 && value.length <= max;

const unavailableProof = (statusArquivo: "SEM_ARQUIVO" | "ARQUIVO_AUSENTE" | "STORAGE_INDISPONIVEL") =>
  ({ arquivoDisponivel: false, arquivoUrl: null, expiraEm: null, statusArquivo });

export function createDeliveryControllers(deps: AppDependencies) {
  const wrap = (handler: RequestHandler): RequestHandler =>
    (req, res, next) => { Promise.resolve(handler(req, res, next)).catch(next); };
  const refFor = (req: Request) => {
    if (!/^\d{44}$/.test(req.params.id)) throw new HttpError(400, "Identificador de entrega inválido");
    return deps.db.doc(`tenants/${req.user!.tenantId}/deliveries/${req.params.id}`);
  };
  const authorizedData = (req: Request, snap: DocumentSnapshot): DocumentData => {
    if (!snap.exists) throw new HttpError(404, "Entrega não encontrada");
    const data = snap.data()!;
    if (req.user!.role === "driver" && data.driverId !== req.user!.uid) {
      throw new HttpError(403, "Entrega não atribuída ao motorista");
    }
    return data;
  };
  const signed = async (path: string) => {
    if (!await deps.proofStorage.exists(path)) {
      return { arquivoDisponivel: false, arquivoUrl: null, expiraEm: null };
    }
    const expires = Date.now() + SIGNED_URL_MS;
    const arquivoUrl = await deps.proofStorage.signedUrl(path, expires);
    return { arquivoDisponivel: true, arquivoUrl, expiraEm: new Date(expires).toISOString() };
  };

  const authorizeDelivery = wrap(async (req, _res, next) => {
    authorizedData(req, await refFor(req).get());
    next();
  });

  const importXML = wrap(async (req, res) => {
    const parsed = parseNFeXML(req.body?.xmlContent);
    const driverId = req.body?.driverId;
    const { tenantId, uid } = req.user!;
    if (driverId !== undefined) {
      if (!text(driverId, 128) || driverId.includes("/")) {
        throw new HttpError(400, "Motorista inválido");
      }
      const driver = await deps.auth.getUser(driverId).catch((error: unknown) => {
        if (error instanceof Error && "code" in error && error.code === "auth/user-not-found") return null;
        throw error;
      });
      if (driver?.customClaims?.role !== "driver" || driver.customClaims.tenantId !== tenantId || driver.disabled) {
        throw new HttpError(422, "Motorista não encontrado nesta empresa");
      }
    }
    const data = {
      tenantId, chaveNFe: parsed.chave, numeroNF: parsed.numero,
      emitente: parsed.emitente,
      valorTotal: parsed.valorTotal, destinatario: parsed.destinatario,
      status: "PENDENTE", criadoEm: new Date().toISOString(), criadoPor: uid,
      driverId: driverId ?? null,
    };
    const ref = deps.db.doc(`tenants/${tenantId}/deliveries/${parsed.chave}`);
    await deps.db.runTransaction(async tx => {
      if ((await tx.get(ref)).exists) throw new HttpError(409, "NF-e já importada");
      tx.create(ref, data);
    });
    res.status(201).json({ id: parsed.chave, ...data });
  });

  const listDeliveries = wrap(async (req, res) => {
    if (!req.user) {
      throw new HttpError(401, "Autenticação obrigatória");
    }

    const result = await listTenantDeliveries(
      deps,
      req.user,
      req.query,
    );

    res.json(result);
  });

  const listPendingDeliveries = wrap(async (req, res) => {
    res.json(await listTenantPendingDeliveries(deps.db, req.user!.tenantId, req.query));
  });

  const getDelivery = wrap(async (req, res) => {
    const data = authorizedData(req, await refFor(req).get());
    const result = { ...data };
    // Internal paths and upload reservations are never returned.
    delete result.uploadLease;
    if (data.comprovante || data.status !== "PENDENTE") {
      const { arquivoPath, ...proof } = data.comprovante ?? {};
      let access;
      if (typeof arquivoPath !== "string" || !arquivoPath.trim()) {
        access = unavailableProof("SEM_ARQUIVO");
      } else {
        try {
          const signedAccess = await signed(arquivoPath);
          access = signedAccess.arquivoDisponivel
            ? { ...signedAccess, statusArquivo: "DISPONIVEL" }
            : unavailableProof("ARQUIVO_AUSENTE");
        } catch (error) {
          if (error instanceof ProofObjectMissingError) {
            access = unavailableProof("ARQUIVO_AUSENTE");
          } else {
            deps.logger.error({ severity: "ERROR", event: "proof_access_failed", requestId: res.locals.requestId });
            access = unavailableProof("STORAGE_INDISPONIVEL");
          }
        }
      }
      result.comprovante = { ...proof, ...access };
    }
    res.set("Cache-Control", "no-store").json({ id: req.params.id, ...result });
  });

  const submitProof = wrap(async (req, res) => {
    const key = req.get("Idempotency-Key");
    if (!key || !/^[A-Za-z0-9_-]{1,128}$/.test(key)) {
      throw new HttpError(400, "Idempotency-Key obrigatória (1 a 128 caracteres alfanuméricos, _ ou -)");
    }
    // Portuguese contract names and legacy English-route fields are supported.
    const recebedorNome = req.body.recebedor ?? req.body.recebedorNome;
    const dataHoraEntrega = req.body.dataHora ?? req.body.dataHoraEntrega;
    const file = req.file;
    if (!file || !text(recebedorNome) || !text(dataHoraEntrega, 40) ||
        !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(dataHoraEntrega) ||
        !Number.isFinite(Date.parse(dataHoraEntrega))) {
      throw new HttpError(400, "Foto, nome do recebedor e data/hora ISO com fuso são obrigatórios");
    }
    if (!hasValidProofSignature(file.mimetype, file.buffer)) {
      throw new HttpError(415, "Conteúdo do arquivo incompatível com o tipo informado");
    }
    const ref = refFor(req);
    const idemRef = deps.db.doc(`tenants/${req.user!.tenantId}/idempotency/${key}`);
    const receiver = recebedorNome.trim();
    const hashFor = (name: string) => createHash("sha256").update(JSON.stringify([
      req.params.id, req.user!.uid, name, dataHoraEntrega, file.mimetype,
    ])).update(file.buffer).digest("hex");
    const fingerprint = hashFor(receiver);
    const owner = randomUUID();
    const proofPath = (hash: string) => `tenants/${req.user!.tenantId}/deliveries/${req.params.id}/proofs/${hash}`;
    const reserved = await deps.db.runTransaction(async tx => {
      const delivery = authorizedData(req, await tx.get(ref));
      const previous = (await tx.get(idemRef)).data();
      if (previous && previous.fingerprint !== fingerprint &&
          (receiver === recebedorNome || previous.fingerprint !== hashFor(recebedorNome))) {
        throw new HttpError(409, "Idempotency-Key já usada para outra operação");
      }
      if (previous?.state === "completed") return { completed: true, proof: previous.proof };
      if (previous?.leaseUntil > Date.now() || delivery.uploadLease?.leaseUntil > Date.now()) {
        throw new HttpError(409, "Upload em andamento; repita a mesma chave após a conclusão", "UPLOAD_EM_ANDAMENTO");
      }
      if (!["PENDENTE", "REJEITADO"].includes(delivery.status)) {
        throw new HttpError(409, "Estado da entrega não permite novo comprovante");
      }
      const leaseUntil = Date.now() + LEASE_MS;
      const reservedFingerprint = previous?.fingerprint ?? fingerprint;
      tx.set(idemRef, { state: "pending", fingerprint: reservedFingerprint, owner, leaseUntil });
      tx.update(ref, { uploadLease: { owner, leaseUntil } });
      return { completed: false, proof: null, reservedFingerprint };
    });
    let proof = reserved.proof;
    if (!reserved.completed) {
      const arquivoPath = proofPath(reserved.reservedFingerprint);
      try {
        // Outside Firestore callbacks: retries must not repeat side effects.
        await deps.proofStorage.uploadIfAbsent(arquivoPath, file.buffer, file.mimetype);
        proof = {
          recebedorNome: receiver, dataHoraEntrega, arquivoPath,
          enviadoEm: new Date().toISOString(), motoristaId: req.user!.uid,
        };
        await deps.db.runTransaction(async tx => {
          const delivery = authorizedData(req, await tx.get(ref));
          const operation = (await tx.get(idemRef)).data();
          if (operation?.owner !== owner || delivery.uploadLease?.owner !== owner ||
              !["PENDENTE", "REJEITADO"].includes(delivery.status)) {
            throw new HttpError(409, "Reserva de upload alterada; repita a mesma chave", "RESERVA_UPLOAD_ALTERADA");
          }
          tx.update(ref, { status: "COMPROVADO", comprovante: proof, conferencia: null, uploadLease: null });
          tx.set(idemRef, {
            state: "completed", fingerprint: reserved.reservedFingerprint, proof, completedAt: new Date().toISOString(),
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
    const { arquivoPath, ...publicProof } = proof;
    const access = await signed(arquivoPath);
    if (!access.arquivoDisponivel) throw new HttpError(410, "Arquivo do comprovante não está mais disponível");
    res.json({
      message: "Comprovante registrado com sucesso", id: req.params.id, status: "COMPROVADO",
      comprovante: { ...publicProof, ...access },
    });
  });

  const checkProof = wrap(async (req, res) => {
    const aprovado = req.body.decisao !== undefined
      ? req.body.decisao === "APROVAR" ? true : req.body.decisao === "REJEITAR" ? false : undefined
      : req.body.aprovado;
    const motivo = req.body.motivo ?? req.body.motivoRejeicao;
    if (typeof aprovado !== "boolean" || (!aprovado && !text(motivo, 500))) {
      throw new HttpError(400, "Decisão inválida ou motivo da rejeição ausente");
    }
    const ref = refFor(req);
    const update = {
      status: aprovado ? "CONFERIDO" : "REJEITADO",
      conferencia: {
        aprovado, motivoRejeicao: aprovado ? null : motivo.trim(),
        conferidoPor: req.user!.uid, conferidoEm: new Date().toISOString(),
      },
    };
    await deps.db.runTransaction(async tx => {
      const data = authorizedData(req, await tx.get(ref));
      if (data.status !== "COMPROVADO") throw new HttpError(409, "Entrega não está comprovada");
      tx.update(ref, update);
    });
    res.json({ id: req.params.id, ...update });
  });

  return { authorizeDelivery, importXML, listDeliveries, listPendingDeliveries, getDelivery, submitProof, checkProof };
}
