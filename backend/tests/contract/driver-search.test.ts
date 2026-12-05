import type { Auth, UserRecord } from "firebase-admin/auth";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { findActiveDrivers } from "../../src/services/driver-search.service.js";
import { fixture } from "../helpers.js";

const route = "/api/v1/usuarios/motoristas";
const driver = (uid: string, fields: Partial<UserRecord> = {}) => ({
  uid, displayName: "Álvaro Souza", email: "alvaro@example.test", disabled: false,
  customClaims: { tenantId: "tenant-a", role: "driver", metadata: "privado" }, ...fields,
}) as UserRecord;

function setup() {
  const f = fixture();
  f.users.financial = { uid: "finance-a", role: "financeiro", tenantId: "tenant-a" };
  const listUsers = vi.fn<Auth["listUsers"]>();
  f.deps.auth.listUsers = listUsers;
  const search = (token = "operator") => request(f.app).get(route).auth(token, { type: "bearer" });
  return { f, listUsers, search };
}

describe("consulta de motoristas na importação de XML", () => {
  it("permite admin e operador e bloqueia acesso anônimo, motorista e financeiro", async () => {
    const { f, search, listUsers } = setup();
    listUsers.mockResolvedValue({ users: [] });
    expect((await request(f.app).get(route)).status).toBe(401);
    for (const token of ["driver", "financial"]) expect((await search(token)).status).toBe(403);
    expect(listUsers).not.toHaveBeenCalled();

    for (const token of ["operator", "admin"]) {
      const response = await search(token);
      expect(response.status).toBe(200);
      expect(response.headers["cache-control"]).toBe("no-store");
      expect(response.body).toEqual({ itens: [] });
    }
  });

  it("busca por nome ou e-mail sem distinção de maiúsculas, percorrendo páginas", async () => {
    const { search, listUsers } = setup();
    listUsers
      .mockResolvedValueOnce({ users: [
        driver("outro-tenant", { customClaims: { tenantId: "tenant-b", role: "driver" } }),
        driver("desativado", { disabled: true }),
        driver("operador", { customClaims: { tenantId: "tenant-a", role: "operator" } }),
        driver("sem-claims", { customClaims: undefined }),
      ], pageToken: "pagina-interna" })
      .mockResolvedValueOnce({ users: [driver("valido"), driver("sem-correspondencia", { displayName: "Ana Lima" })] })
      .mockResolvedValueOnce({ users: [driver("sem-nome", { displayName: undefined, email: "ANA+Entregas@example.test" })] });

    const byName = await search().query({ q: "  ÁLVARO " });
    expect(byName.body).toEqual({ itens: [{ uid: "valido", nome: "Álvaro Souza", email: "alvaro@example.test" }] });
    expect(listUsers.mock.calls).toEqual([[1000, undefined], [1000, "pagina-interna"]]);

    const byEmail = await search().query({ q: "ana+entregas@EXAMPLE.TEST" });
    expect(byEmail.body).toEqual({ itens: [{ uid: "sem-nome", nome: null, email: "ANA+Entregas@example.test" }] });
  });

  it("limita o retorno aos primeiros vinte resultados elegíveis", async () => {
    const { search, listUsers } = setup();
    const users = Array.from({ length: 21 }, (_, index) => driver(String(index)));
    listUsers.mockResolvedValue({ users, pageToken: "nao-utilizado" });
    const response = await search().query({ q: "souza" });
    expect(response.status).toBe(200);
    expect(response.body.itens.map(({ uid }: { uid: string }) => uid)).toEqual(users.slice(0, 20).map(({ uid }) => uid));
    expect(listUsers).toHaveBeenCalledTimes(1);
  });

  it("rejeita empresa enviada pelo cliente e consultas inválidas", async () => {
    const { search, listUsers } = setup();
    expect((await search().query({ tenantId: "tenant-b" })).status).toBe(400);
    expect((await search().send({ tenantId: "tenant-b" })).status).toBe(400);
    expect((await search().query("q=Ana&q=Joao")).status).toBe(400);
    expect((await search().query({ q: "a".repeat(255) })).status).toBe(400);
    expect(listUsers).not.toHaveBeenCalled();
  });

  it("responde com falha de serviço quando uma página do Firebase falha", async () => {
    const { search, listUsers } = setup();
    listUsers.mockResolvedValueOnce({ users: [driver("resultado-parcial")], pageToken: "proxima" })
      .mockRejectedValueOnce(new Error("detalhes do Firebase"));
    const response = await search();
    expect(response.status).toBe(503);
    expect(response.body).toEqual({ error: "Não foi possível consultar os motoristas agora." });
  });

  it("interrompe a busca quando o Firebase excede o prazo", async () => {
    vi.useFakeTimers();
    try {
      const listUsers = vi.fn<Auth["listUsers"]>(() => new Promise(() => undefined));
      const assertion = expect(findActiveDrivers({ listUsers }, "tenant-a", "Ana")).rejects.toMatchObject({ status: 503 });
      await vi.advanceTimersByTimeAsync(5_000);
      await assertion;
      expect(listUsers).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });
});
