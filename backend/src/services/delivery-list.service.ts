import {
  FieldPath,
  type Query,
  type QueryDocumentSnapshot,
} from "firebase-admin/firestore";

import type { AppDependencies } from "../dependencies.js";
import type {
  AuthenticatedUser,
} from "../middlewares/auth.middleware.js";

import { HttpError } from "../utils/httpError.js";
import { isDeliveryId } from "../utils/deliveryId.js";

const VALID_STATUSES = [
  "PENDENTE",
  "COMPROVADO",
  "CONFERIDO",
  "REJEITADO",
] as const;

type Cursor = [createdAt: string, id: string];
const invalidCursor = () => new HttpError(400, "cursor inválido", "CURSOR_INVALIDO");

function isCanonicalDate(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
}

function decodeCursor(value: string): string | Cursor {
  if (/^\d{44}$/.test(value)) return value; // Cursor legado.
  const encoded = /^v1\.([A-Za-z0-9_-]{1,120})$/.exec(value)?.[1];
  if (encoded) {
    try {
      const data: unknown = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
      if (Array.isArray(data) && data.length === 2 && isCanonicalDate(data[0]) &&
          typeof data[1] === "string" && isDeliveryId(data[1])) {
        return [data[0], data[1]];
      }
    } catch {
      // A mesma resposta atende cursores inválidos em qualquer formato.
    }
  }
  throw invalidCursor();
}

function optionalString(
  value: unknown,
  field: string,
): string | undefined {
  if (value === undefined) return undefined;

  if (typeof value !== "string" || !value.trim()) {
    throw new HttpError(400, `${field} inválido`);
  }

  return value;
}

function parseFilters(input: Record<string, unknown>) {
  // Identidade e empresa não são filtros escolhidos pelo cliente.
  if (
    input.tenantId !== undefined ||
    input.driverId !== undefined
  ) {
    throw new HttpError(
      400,
      "Tenant e motorista são definidos pela autenticação",
    );
  }

  const rawLimit = optionalString(input.limit, "limit");
  if (input.cursor !== undefined && typeof input.cursor !== "string") throw invalidCursor();
  const cursor = input.cursor === undefined ? undefined : decodeCursor(input.cursor);
  const status = optionalString(input.status, "status");

  if (rawLimit !== undefined && !/^\d+$/.test(rawLimit)) {
    throw new HttpError(400, "limit deve ser um inteiro");
  }

  const limit = rawLimit === undefined
    ? 20
    : Number(rawLimit);

  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw new HttpError(400, "limit deve estar entre 1 e 100");
  }

  if (status !== undefined && !VALID_STATUSES.some((valid) => valid === status)) {
    throw new HttpError(400, "status inválido");
  }

  return { limit, cursor, status };
}

function scopeDeliveries(deps: Pick<AppDependencies, "db">, user: AuthenticatedUser) {
  const collection = deps.db.collection(`tenants/${user.tenantId}/deliveries`);
  const query: Query = user.role === "driver" ? collection.where("driverId", "==", user.uid) : collection;
  return { collection, query };
}

export async function summarizeTenantDeliveries(deps: Pick<AppDependencies, "db">, user: AuthenticatedUser) {
  const { query } = scopeDeliveries(deps, user);
  return deps.db.runTransaction(async (transaction) => {
    const [total, ...byStatus] = await Promise.all([
      transaction.get(query.count()),
      ...VALID_STATUSES.map((status) => transaction.get(query.where("status", "==", status).count())),
    ]);
    return {
      total: total.data().count,
      porStatus: Object.fromEntries(VALID_STATUSES.map((status, index) => [status, byStatus[index].data().count])),
    };
  }, { readOnly: true });
}

function toListItem(doc: QueryDocumentSnapshot) {
  const data = doc.data();

  // Lista explícita: não devolver uploadLease ou caminhos privados.
  return {
    id: doc.id,
    chaveNFe: data.chaveNFe,
    numeroNF: data.numeroNF,
    ...(data.identificacaoDocumento ? { identificacaoDocumento: data.identificacaoDocumento } : {}),
    emitente: data.emitente ?? null,
    destinatario: data.destinatario,
    valorTotal: data.valorTotal,
    status: data.status,
    ...(data.status === "REJEITADO" && typeof data.conferencia?.motivoRejeicao === "string"
      ? { motivoRejeicao: data.conferencia.motivoRejeicao } : {}),
    driverId: data.driverId ?? null,
    criadoEm: data.criadoEm,
  };
}

export async function listTenantDeliveries(
  deps: Pick<AppDependencies, "db">,
  user: AuthenticatedUser,
  input: Record<string, unknown>,
) {
  const { limit, cursor, status } = parseFilters(input);

  const { collection, query: scopedQuery } = scopeDeliveries(deps, user);
  let query = scopedQuery;

  if (status !== undefined) {
    query = query.where("status", "==", status);
  }

  query = query.orderBy("criadoEm", "desc").orderBy(FieldPath.documentId(), "desc");

  if (typeof cursor === "string") {
    const anchor = (await collection.doc(cursor).get()).data();
    if (!anchor || !isCanonicalDate(anchor.criadoEm) ||
        (user.role === "driver" && anchor.driverId !== user.uid)) throw invalidCursor();
    query = query.startAfter(anchor.criadoEm, cursor);
  } else if (cursor) {
    query = query.startAfter(...cursor);
  }

  const snapshot = await query.limit(limit + 1).get();
  const visible = snapshot.docs.slice(0, limit);
  const last = visible.at(-1);

  return {
    itens: visible.map(toListItem),
    proximoCursor:
      snapshot.docs.length > limit && last
        ? "v1." + Buffer.from(JSON.stringify([last.get("criadoEm"), last.id])).toString("base64url")
        : null,
  };
}
