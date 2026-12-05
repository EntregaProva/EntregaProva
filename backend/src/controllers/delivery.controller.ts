import { createHash, randomUUID } from "node:crypto";
import { Request, RequestHandler } from "express";
import { DocumentData, DocumentSnapshot } from "firebase-admin/firestore";
import { AppDependencies } from "../dependencies.js";
import { parseNFeXML } from "../utils/xmlParser.js";
import { HttpError } from "../utils/httpError.js";
import { listTenantDeliveries, summarizeTenantDeliveries } from "../services/delivery-list.service.js";
import { listTenantPendingDeliveries } from "../services/delivery-aging.service.js";
import { ProofObjectMissingError } from "../services/proof-storage.js";
import { hasValidProofSignature } from "../utils/proofFile.js";
import { isDeliveryId } from "../utils/deliveryId.js";
import { validateNFeKey } from "../utils/nfeKeyValidator.js";

const LEASE_MS = 60_000;
export const SIGNED_URL_MS = 15 * 60 * 1000;
const text = (value: unknown, max = 200): value is string =>
  typeof value === "string" && value.trim().length > 0 && value.length <= max;
const awaitingProof = (status: unknown) => status === "PENDENTE" || status === "REJEITADO";

function standaloneFields(body: Record<string, unknown>) {
  if (body.tenantId !== undefined || body.driverId !== undefined) {
    throw new HttpError(400, "Empresa e motorista são definidos pela autenticação");
  }
  const optionalText = (value: unknown, field: string) => {
    if (value === undefined) return null;
    if (!text(value)) throw new HttpError(400, `${field} inválido`);
    return value.trim();
  };
  const chaveNFe = optionalText(body.chaveNFe, "Chave da NF-e");
  const identificacaoDocumento = optionalText(body.identificacaoDocumento, "Identificação do documento");
  const destinatario = optionalText(body.destinatario, "Destinatário");
  if (chaveNFe && !validateNFeKey(chaveNFe).isValid) throw new HttpError(422, "Chave da NF-e inválida");
  if (!chaveNFe && (!identificacaoDocumento || /^\d{44}$/.test(identificacaoDocumento))) {
    throw new HttpError(400, "Informe a identificação do documento ou uma chave da NF-e válida");
  }
  return { chaveNFe, identificacaoDocumento, destinatario };
}

const unavailableProof = (statusArquivo: "SEM_ARQUIVO" | "ARQUIVO_AUSENTE" | "STORAGE_INDISPONIVEL") =>
  ({ arquivoDisponivel: false, arquivoUrl: null, expiraEm: null, statusArquivo });

export function createDeliveryControllers(deps: AppDependencies) {
  const wrap = (handler: RequestHandler): RequestHandler =>
    (req, res, next) => { Promise.resolve(handler(req, res, next)).catch(next); };
  const refFor = (req: Request) => {
    if (!isDeliveryId(req.params.id)) throw new HttpError(400, "Identificador de entrega inválido");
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
  const readProofAccess = async (path: unknown, requestId: string) => {
    if (typeof path !== "string" || !path.trim()) return unavailableProof("SEM_ARQUIVO");
    try {
      if (!await deps.proofStorage.exists(path)) return unavailableProof("ARQUIVO_AUSENTE");
      const expires = Date.now() + SIGNED_URL_MS;
      const arquivoUrl = await deps.proofStorage.signedUrl(path, expires);
      return { arquivoDisponivel: true, arquivoUrl, expiraEm: new Date(expires).toISOString(), statusArquivo: "DISPONIVEL" };
    } catch (error) {
      if (error instanceof ProofObjectMissingError) return unavailableProof("ARQUIVO_AUSENTE");
      deps.logger.error({ severity: "ERROR", event: "proof_access_failed", requestId });
      return unavailableProof("STORAGE_INDISPONIVEL");
    }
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
    const fiscal = {
      chaveNFe: parsed.chave, numeroNF: parsed.numero, emitente: parsed.emitente,
      valorTotal: parsed.valorTotal, destinatario: parsed.destinatario,
    };
    const data = {
      tenantId, ...fiscal,
      status: "PENDENTE", criadoEm: new Date().toISOString(), criadoPor: uid,
      driverId: driverId ?? null,
    };
    const ref = deps.db.doc(`tenants/${tenantId}/deliveries/${parsed.chave}`);
    const imported = await deps.db.runTransaction(async tx => {
      const current = (await tx.get(ref)).data();
      if (!current) {
        tx.create(ref, data);
        return data;
      }
      if (current.aguardaXml !== true) throw new HttpError(409, "NF-e já importada");
      if (driverId !== undefined && current.driverId !== driverId) {
        throw new HttpError(409, "A entrega já está vinculada ao motorista que registrou o canhoto");
      }
      tx.update(ref, { ...fiscal, aguardaXml: false });
      return { ...data, status: current.status, criadoEm: current.criadoEm, criadoPor: current.criadoPor, driverId: current.driverId };
    });
    res.status(201).json({ id: parsed.chave, ...imported });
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

  const summarizeDeliveries = wrap(async (req, res) => {
    res.set("Cache-Control", "no-store").json(await summarizeTenantDeliveries(deps, req.user!));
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
      result.comprovante = { ...proof, ...await readProofAccess(arquivoPath, res.locals.requestId) };
    }
    res.set("Cache-Control", "no-store").json({ id: req.params.id, ...result });
  });

  const submitProof = (standalone: boolean) => wrap(async (req, res) => {
    const key = req.get("Idempotency-Key");
    if (!key || !/^[A-Za-z0-9_-]{1,128}$/.test(key)) {
      throw new HttpError(400, "Idempotency-Key obrigatória (1 a 128 caracteres alfanuméricos, _ ou -)");
    }
    // Portuguese contract names and legacy English-route fields are supported.
    const body = req.body ?? {};
    const recebedorNome = standalone ? body.recebedorNome : body.recebedor ?? body.recebedorNome;
    const dataHoraEntrega = standalone ? body.dataHoraEntrega : body.dataHora ?? body.dataHoraEntrega;
    const file = req.file;
    if (!file || !text(recebedorNome) || !text(dataHoraEntrega, 40) ||
        !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(dataHoraEntrega) ||
        !Number.isFinite(Date.parse(dataHoraEntrega))) {
      throw new HttpError(400, "Foto, nome do recebedor e data/hora ISO com fuso são obrigatórios");
    }
    if (!hasValidProofSignature(file.mimetype, file.buffer)) {
      throw new HttpError(415, "Conteúdo do arquivo incompatível com o tipo informado");
    }
    const fields = standalone ? standaloneFields(body) : null;
    const { tenantId, uid } = req.user!;
    const idemRef = deps.db.doc(`tenants/${tenantId}/idempotency/${key}`);
    const proposedId = fields ? fields.chaveNFe ?? `avulso_${randomUUID()}` : req.params.id;
    const legacyRef = fields ? null : refFor(req);
    const receiver = recebedorNome.trim();
    const hashFor = (name: string) => createHash("sha256").update(JSON.stringify(fields
      ? ["avulso", uid, name, dataHoraEntrega, file.mimetype, fields]
      : [proposedId, uid, name, dataHoraEntrega, file.mimetype])).update(file.buffer).digest("hex");
    const fingerprint = hashFor(receiver);
    const owner = randomUUID();
    const reserved = await deps.db.runTransaction(async tx => {
      const legacy = legacyRef ? authorizedData(req, await tx.get(legacyRef)) : null;
      const previous = (await tx.get(idemRef)).data();
      if (previous && previous.fingerprint !== fingerprint &&
          (fields || receiver === recebedorNome || previous.fingerprint !== hashFor(recebedorNome))) {
        throw new HttpError(409, "Idempotency-Key já usada para outra operação");
      }
      const id = fields ? previous?.deliveryId ?? proposedId : proposedId;
      const ref = legacyRef ?? deps.db.doc(`tenants/${tenantId}/deliveries/${id}`);
      const snapshot = fields ? await tx.get(ref) : null;
      const delivery = snapshot?.exists ? authorizedData(req, snapshot) : legacy;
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
          enviadoEm: new Date().toISOString(), motoristaId: uid,
          ...(fields?.identificacaoDocumento ? { identificacaoDocumento: fields.identificacaoDocumento } : {}),
          ...(fields?.destinatario ? { destinatarioInformado: fields.destinatario } : {}),
        };
        await deps.db.runTransaction(async tx => {
          const snapshot = await tx.get(ref);
          const delivery = reserved.existed || snapshot.exists ? authorizedData(req, snapshot) : null;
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
    const { arquivoPath, ...publicProof } = proof ?? {};
    const access = await readProofAccess(arquivoPath, res.locals.requestId);
    res.set("Cache-Control", "no-store").json({
      message: "Comprovante registrado com sucesso", id, status: "COMPROVADO",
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

  return { authorizeDelivery, importXML, listDeliveries, summarizeDeliveries, listPendingDeliveries, getDelivery,
    submitProof: submitProof(false), submitStandaloneProof: submitProof(true), checkProof };
}
