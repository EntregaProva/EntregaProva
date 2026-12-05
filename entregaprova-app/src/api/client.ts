import { auth } from "../firebase.ts";

const API_URL = (import.meta.env.VITE_API_URL ?? "http://localhost:3000").replace(/\/$/, "");
const API_PREFIX = import.meta.env.VITE_API_PREFIX ?? "/api/v1";
const DEADLINE_MS = 45_000;
const RETRYABLE_STATUSES = new Set([500, 502, 503, 504]);
const TRANSIENT_PROOF_CODES = new Set(["UPLOAD_EM_ANDAMENTO", "RESERVA_UPLOAD_ALTERADA"]);

export const apiUrl = (path: string) => API_URL + API_PREFIX + path;
export const apiHealthUrl = apiUrl("/health");

export class ApiError extends Error {
  constructor(public readonly status: number, message: string, public readonly code?: string) {
    super(message);
  }
}

export interface ApiSession {
  uid: string;
  tenantId: string;
  role: string;
}

interface ApiOptions {
  retryProof?: boolean;
  onWaking?: (waking: boolean) => void;
  session?: ApiSession;
}

const MENSAGEM_POR_STATUS: Record<number, string> = {
  401: "Sua sessão expirou. Entre novamente.",
  403: "Você não tem permissão para fazer isso.",
  404: "Não encontramos o que você procurou.",
  413: "Arquivo grande demais.",
  415: "Tipo de arquivo não aceito.",
  500: "O servidor teve um problema. Tente de novo em instantes.",
  502: "O servidor está indisponível. Tente de novo em instantes.",
  503: "O servidor está indisponível. Tente de novo em instantes.",
  504: "O servidor está demorando para responder. Tente de novo em instantes.",
};

async function responseError(res: Response): Promise<ApiError> {
  const fallback = MENSAGEM_POR_STATUS[res.status] ?? "Não foi possível concluir (código " + res.status + ").";
  if (res.status < 400 || res.status >= 500 || !res.headers.get("Content-Type")?.includes("application/json")) {
    return new ApiError(res.status, fallback);
  }
  const body: unknown = await res.json().catch(() => null);
  if (!body || typeof body !== "object") return new ApiError(res.status, fallback);
  const data = body as Record<string, unknown>;
  const message = [data.error, data.message, data.detail].find(
    (value): value is string => typeof value === "string" && value.trim().length > 0 && value.length <= 500,
  );
  return new ApiError(res.status, message ?? fallback, typeof data.code === "string" ? data.code : undefined);
}

export function mensagemDoErro(erro: unknown): string {
  if (erro instanceof ApiError) return erro.message;
  return "Algo deu errado. Tente novamente.";
}

export function isTransientProofError(error: unknown): boolean {
  return error instanceof ApiError && (
    error.status === 0 || error.status >= 500 || error.status === 429 ||
    (error.status === 409 && TRANSIENT_PROOF_CODES.has(error.code ?? ""))
  );
}

function abortable<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason);
    signal.addEventListener("abort", abort, { once: true });
    if (signal.aborted) abort();
    void promise.then(resolve, reject).finally(() => signal.removeEventListener("abort", abort));
  });
}

async function waitForRetry(ms: number, signal: AbortSignal) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await abortable(new Promise<void>((resolve) => { timer = setTimeout(resolve, ms); }), signal);
  } finally {
    clearTimeout(timer);
  }
}

export async function apiFetch<T>(path: string, init: RequestInit = {}, options: ApiOptions = {}): Promise<T> {
  const method = (init.method ?? "GET").toUpperCase();
  const headers = new Headers(init.headers);
  const retryProof = method === "POST" && options.retryProof === true && headers.has("Idempotency-Key");
  const canRetry = method === "GET" || retryProof;
  const controller = new AbortController();
  const { signal } = controller;
  const timeoutError = new ApiError(0, "O servidor não respondeu em até 45 segundos. Tente novamente.", "TEMPO_LIMITE");
  const cancel = () => controller.abort(new ApiError(0, "Envio cancelado.", "CANCELADO"));
  init.signal?.addEventListener("abort", cancel, { once: true });
  if (init.signal?.aborted) cancel();
  const timeout = setTimeout(() => controller.abort(timeoutError), DEADLINE_MS);
  const user = auth.currentUser;
  let delay = 300;
  let transientRetries = 0;
  let renewed = false;

  async function authorize(refresh: boolean) {
    signal.throwIfAborted();
    if (user !== auth.currentUser) throw new ApiError(401, MENSAGEM_POR_STATUS[401]);
    if (!user) {
      if (options.session) throw new ApiError(401, MENSAGEM_POR_STATUS[401]);
      return;
    }
    try {
      let token: string;
      if (options.session) {
        const { claims, token: scopedToken } = await abortable(user.getIdTokenResult(refresh), signal);
        if (user.uid !== options.session.uid || claims.tenantId !== options.session.tenantId ||
            claims.role !== options.session.role) {
          throw new ApiError(403, "A sessão atual não pode enviar este comprovante.", "SESSAO_ALTERADA");
        }
        token = scopedToken;
      } else {
        token = await abortable(user.getIdToken(refresh), signal);
      }
      if (user !== auth.currentUser) throw new ApiError(401, MENSAGEM_POR_STATUS[401]);
      headers.set("Authorization", "Bearer " + token);
    } catch (error) {
      signal.throwIfAborted();
      if (error instanceof ApiError) throw error;
      if (error && typeof error === "object" && "code" in error && (error.code === "auth/network-request-failed" || error.code === "auth/timeout")) {
        throw new ApiError(0, "Não foi possível conectar para verificar a sessão.");
      }
      throw new ApiError(401, MENSAGEM_POR_STATUS[401]);
    }
  }

  try {
    signal.throwIfAborted();
    if (globalThis.navigator?.onLine === false) throw new ApiError(0, "Sem conexão com a internet.");
    await authorize(Boolean(options.session));
    while (true) {
      signal.throwIfAborted();
      if (user !== auth.currentUser) throw new ApiError(401, MENSAGEM_POR_STATUS[401]);
      let res: Response | undefined;
      const waking = canRetry && setTimeout(() => options.onWaking?.(true), 3000);
      try {
        res = await fetch(apiUrl(path), { ...init, headers: new Headers(headers), signal });
      } catch {
        signal.throwIfAborted();
        if (!canRetry || (retryProof && transientRetries > 0)) {
          throw new ApiError(0, "Não foi possível falar com o servidor. Verifique a conexão e tente novamente.");
        }
      } finally {
        if (waking) clearTimeout(waking);
      }

      if (res?.status === 401 && user && !renewed) {
        renewed = true;
        await res.body?.cancel().catch(() => undefined);
        await authorize(true);
        continue;
      }
      if (res && (!canRetry || !RETRYABLE_STATUSES.has(res.status) || (retryProof && transientRetries > 0))) {
        options.onWaking?.(false);
        if (!res.ok) throw await responseError(res);
        if (res.status === 204) return undefined as T;
        return await res.json() as T;
      }
      await res?.body?.cancel().catch(() => undefined);
      options.onWaking?.(true);
      await waitForRetry(delay, signal);
      transientRetries += 1;
      delay = Math.min(Math.round(delay * 1.7), 2500);
    }
  } catch (error) {
    signal.throwIfAborted();
    throw error;
  } finally {
    clearTimeout(timeout);
    init.signal?.removeEventListener("abort", cancel);
    options.onWaking?.(false);
  }
}
