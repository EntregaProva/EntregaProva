import { afterEach, beforeEach, expect, it, vi } from "vitest";

const { auth, user } = vi.hoisted(() => {
  const user = { uid: "driver", getIdToken: vi.fn(), getIdTokenResult: vi.fn() };
  return { user, auth: { currentUser: user } };
});
vi.mock("../firebase.ts", () => ({ auth }));

import { apiFetch, isTransientProofError } from "./client.ts";

const transport = vi.fn<typeof fetch>();

beforeEach(() => {
  auth.currentUser = user;
  user.getIdToken.mockReset().mockResolvedValue("original");
  user.getIdTokenResult.mockReset();
  transport.mockReset();
  vi.stubGlobal("fetch", transport);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("renova uma vez em 401 e mantém os detalhes de 4xx da API", async () => {
  user.getIdToken.mockResolvedValueOnce("anterior").mockResolvedValueOnce("renovado");
  transport.mockResolvedValueOnce(Response.json({ error: "Token vencido" }, { status: 401 }))
    .mockResolvedValueOnce(Response.json({ error: "Conteúdo inválido" }, { status: 415 }));
  await expect(apiFetch("/entregas")).rejects.toMatchObject({ status: 415, message: "Conteúdo inválido" });
  expect(user.getIdToken.mock.calls).toEqual([[false], [true]]);
  expect(new Headers(transport.mock.calls[1][1]?.headers).get("Authorization")).toBe("Bearer renovado");
});

it("repete o multipart apenas com a mesma chave e o mesmo corpo", async () => {
  vi.useFakeTimers();
  const body = new FormData();
  body.set("file", new File(["bytes"], "comprovante.jpg"));
  transport.mockResolvedValueOnce(new Response("502", { status: 502 }))
    .mockResolvedValueOnce(Response.json({ id: "entrega" }));
  const onWaking = vi.fn();
  const request = apiFetch("/deliveries/id/proof", { method: "POST", body, headers: { "Idempotency-Key": "fixa" } },
    { retryProof: true, onWaking });
  await vi.advanceTimersByTimeAsync(300);
  await expect(request).resolves.toEqual({ id: "entrega" });
  expect(transport).toHaveBeenCalledTimes(2);
  for (const [, init] of transport.mock.calls) {
    expect(init?.body).toBe(body);
    expect(new Headers(init?.headers).get("Idempotency-Key")).toBe("fixa");
  }
  expect(onWaking.mock.calls.flat()).toContain(true);
});

it("interrompe o upload ao cancelar e identifica reserva transitória", async () => {
  const controller = new AbortController();
  transport.mockImplementation((_url, init) => new Promise((_resolve, reject) => {
    init?.signal?.addEventListener("abort", () => reject(init.signal?.reason), { once: true });
  }));
  const request = apiFetch("/deliveries/id/proof", { method: "POST", signal: controller.signal });
  const result = expect(request).rejects.toMatchObject({ code: "CANCELADO" });
  await vi.waitFor(() => expect(transport).toHaveBeenCalledOnce());
  controller.abort();
  await result;

  transport.mockResolvedValueOnce(Response.json(
    { error: "Upload em andamento", code: "UPLOAD_EM_ANDAMENTO" }, { status: 409 },
  ));
  await expect(apiFetch("/deliveries/id/proof", { method: "POST" }).catch(isTransientProofError)).resolves.toBe(true);
});

it("recusa o envio quando a claim atual pertence a outra empresa", async () => {
  user.getIdTokenResult.mockResolvedValue({ token: "token", claims: { tenantId: "outra", role: "driver" } });
  await expect(apiFetch("/deliveries/id/proof", { method: "POST" },
    { session: { uid: "driver", tenantId: "empresa", role: "driver" } },
  )).rejects.toMatchObject({ status: 403, code: "SESSAO_ALTERADA" });
  expect(transport).not.toHaveBeenCalled();
});

it("interrompe uma requisição travada em 45 segundos", async () => {
  vi.useFakeTimers();
  transport.mockImplementation((_url, init) => new Promise((_resolve, reject) => {
    init?.signal?.addEventListener("abort", () => reject(init.signal?.reason), { once: true });
  }));
  const request = apiFetch("/deliveries/id/proof", { method: "POST" });
  const result = expect(request).rejects.toMatchObject({ code: "TEMPO_LIMITE" });
  await vi.advanceTimersByTimeAsync(45_000);
  await result;
});
