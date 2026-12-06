import request from "supertest";
import { expect, it, vi } from "vitest";
import { fixture } from "../helpers.js";

it("registra uma solicitação privada e idempotente após confirmação recente", async () => {
  const f = fixture();
  const guard = vi.spyOn(f.deps.auth, "verifyIdToken");
  guard.mockImplementation(async token => {
    if (token === "recente") return { uid: "conta-recente", auth_time: Math.floor(Date.now() / 1000) };
    if (token === "antigo") return { uid: "conta-recente", auth_time: Math.floor(Date.now() / 1000) - 900 };
    if (token === "outra") return { uid: "outra-conta" };
    throw new Error("Inválido");
  });
  const route = "/api/v1/conta/exclusao";
  const post = (token: string, confirmar = true) =>
    request(f.app).post(route).auth(token, { type: "bearer" }).send({ confirmar, uid: "outra-conta" });

  expect((await post("invalido")).status).toBe(401);
  expect((await post("antigo")).status).toBe(403);
  expect((await post("recente", false)).status).toBe(400);
  const first = await post("recente");
  expect(first.status).toBe(202);
  expect(first.headers["cache-control"]).toBe("no-store");
  expect(first.body).toEqual({ protocolo: expect.any(String), solicitadaEm: expect.any(String), status: "RECEBIDA" });
  expect((await post("recente")).body).toEqual(first.body);
  expect((await request(f.app).get(route).auth("recente", { type: "bearer" })).body).toEqual(first.body);
  expect((await request(f.app).get(route).auth("outra", { type: "bearer" })).body).toBeNull();
  expect(guard).toHaveBeenCalledWith("recente", true);
  expect(f.documents.size).toBe(1);
});
