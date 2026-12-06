import { createHash, randomUUID } from "node:crypto";
import type { Request, RequestHandler } from "express";
import type { AppDependencies } from "../dependencies.js";
import { HttpError } from "../utils/httpError.js";

const AUTH_WINDOW_SECONDS = 300;
export const ACCOUNT_DELETIONS = "solicitacoesExclusaoConta";

export interface DeletionRequest {
  uid: string;
  protocolo: string;
  status: "RECEBIDA" | "EM_ANALISE" | "CONCLUIDA";
  solicitadaEm: string;
}

export const deletionDocumentId = (uid: string) => createHash("sha256").update(uid).digest("hex");

export function createAccountDeletionControllers({ auth, db }: AppDependencies) {
  async function identity(req: Request) {
    const token = /^Bearer (\S+)$/.exec(req.headers.authorization ?? "")?.[1];
    if (!token) throw new HttpError(401, "Entre para acessar a solicitação.");
    const user = await auth.verifyIdToken(token, true).catch(() => null);
    if (!user) throw new HttpError(401, "Sua sessão expirou. Entre novamente.");
    return user;
  }

  const route = (action: (req: Request) => Promise<DeletionRequest | null>, status: number): RequestHandler =>
    (req, res, next) => {
      void action(req).then(record => {
        if (!record) {
          res.set("Cache-Control", "no-store").json(null);
          return;
        }
        const { protocolo, solicitadaEm, status: situacao } = record;
        res.set("Cache-Control", "no-store").status(status).json({ protocolo, solicitadaEm, status: situacao });
      }).catch(next);
    };

  return {
    get: route(async req => {
      const { uid } = await identity(req);
      return (await db.doc(`${ACCOUNT_DELETIONS}/${deletionDocumentId(uid)}`).get()).data() as DeletionRequest | undefined ?? null;
    }, 200),
    request: route(async req => {
      const user = await identity(req);
      const now = Math.floor(Date.now() / 1000);
      if (typeof user.auth_time !== "number" || user.auth_time > now || now - user.auth_time > AUTH_WINDOW_SECONDS) {
        throw new HttpError(403, "Confirme sua senha para solicitar a exclusão.", "CONFIRME_IDENTIDADE");
      }
      if (req.body?.confirmar !== true) throw new HttpError(400, "Confirme que deseja solicitar a exclusão.");
      const ref = db.doc(`${ACCOUNT_DELETIONS}/${deletionDocumentId(user.uid)}`);
      const requested: DeletionRequest = {
        uid: user.uid, protocolo: randomUUID(), status: "RECEBIDA", solicitadaEm: new Date().toISOString(),
      };
      return db.runTransaction(async tx => {
        const current = (await tx.get(ref)).data() as DeletionRequest | undefined;
        if (current) return current;
        tx.create(ref, requested);
        return requested;
      });
    }, 202),
  };
}
