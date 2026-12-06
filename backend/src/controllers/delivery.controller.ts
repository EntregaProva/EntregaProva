import { randomUUID } from "node:crypto";
import { Request, RequestHandler } from "express";
import { AppDependencies } from "../dependencies.js";
import { parseNFeXML } from "../utils/xmlParser.js";
import { HttpError } from "../utils/httpError.js";
import { listTenantDeliveries, summarizeTenantDeliveries } from "../services/delivery-list.service.js";
import { listTenantPendingDeliveries } from "../services/delivery-aging.service.js";
import { ProofObjectMissingError } from "../services/proof-storage.js";
import { hasValidProofSignature } from "../utils/proofFile.js";
import { isDeliveryId } from "../utils/deliveryId.js";
import { validateNFeKey } from "../utils/nfeKeyValidator.js";
import { authorizeDeliveryData, requireProofForReview } from "../services/delivery-state.js";
import { registerProof } from "../services/delivery-proof.service.js";
import { appendProofEvent } from "../services/proof-audit.js";

export const SIGNED_URL_MS = 15 * 60 * 1000;
const text = (value: unknown, max = 200): value is string =>
  typeof value === "string" && value.trim().length > 0 && value.length <= max;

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
    authorizeDeliveryData(req.user!, await refFor(req).get());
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
    const data = authorizeDeliveryData(req.user!, await refFor(req).get());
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
    if (!fields && !isDeliveryId(req.params.id)) throw new HttpError(400, "Identificador de entrega inválido");
    const { id, proof } = await registerProof(deps, {
      key, user: req.user!, file, recebedorNome, dataHoraEntrega,
      ...(fields ? { fields } : { deliveryId: req.params.id }),
    });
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
    const eventId = randomUUID();
    const update = {
      status: aprovado ? "CONFERIDO" as const : "REJEITADO" as const,
      conferencia: {
        aprovado, motivoRejeicao: aprovado ? null : motivo.trim(),
        conferidoPor: req.user!.uid, conferidoEm: new Date().toISOString(),
      },
    };
    await deps.db.runTransaction(async tx => {
      const data = authorizeDeliveryData(req.user!, await tx.get(ref));
      requireProofForReview(data.status);
      tx.update(ref, update);
      appendProofEvent(deps.db, tx, ref, req.user!, {
        id: eventId, action: aprovado ? "APROVADO" : "REJEITADO", before: "COMPROVADO", after: update.status,
        sha256: typeof data.comprovante?.sha256 === "string" ? data.comprovante.sha256 : undefined,
      });
    });
    res.json({ id: req.params.id, ...update });
  });

  return { authorizeDelivery, importXML, listDeliveries, summarizeDeliveries, listPendingDeliveries, getDelivery,
    submitProof: submitProof(false), submitStandaloneProof: submitProof(true), checkProof };
}
