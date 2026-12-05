import request from "supertest";
import { expect, it, vi } from "vitest";
import { fixture, key } from "../helpers.js";

it("mantém o formato da listagem mesmo sem entregas", async () => {
    const f = fixture();
    const query = {
        orderBy: () => query,
        limit: () => query,
        get: async () => ({ docs: [] }),
    };
    Object.assign(f.deps.db, {
        collection: () => query,
    });

    const res = await request(f.app)
        .get("/api/v1/entregas")
        .auth("operator", { type: "bearer" });

    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toMatch(/application\/json/);
    expect(res.body).toEqual({
        itens: [],
        proximoCursor: null,
    });
});

it("filtra rejeitadas pelo motorista autenticado e projeta somente o motivo público", async () => {
    const f = fixture();
    const collection = vi.fn(() => query);
    const query = {
        where: vi.fn(),
        orderBy: vi.fn(),
        limit: vi.fn(),
        get: vi.fn(async () => ({
            docs: [{ id: key, data: () => ({
                status: "REJEITADO", driverId: "driver-a", chaveNFe: key,
                conferencia: { motivoRejeicao: "Foto ilegível", conferidoPor: "operador" },
                comprovante: { arquivoPath: "caminho-interno" },
            }) }],
        })),
    };
    query.where.mockReturnValue(query);
    query.orderBy.mockReturnValue(query);
    query.limit.mockReturnValue(query);
    Object.assign(f.deps.db, { collection });

    const res = await request(f.app).get("/api/v1/deliveries?status=REJEITADO").auth("driver", { type: "bearer" });

    expect(res.status).toBe(200);
    expect(collection).toHaveBeenCalledWith("tenants/tenant-a/deliveries");
    expect(query.where.mock.calls).toEqual([["driverId", "==", "driver-a"], ["status", "==", "REJEITADO"]]);
    expect(res.body.itens[0]).toMatchObject({ id: key, status: "REJEITADO", motivoRejeicao: "Foto ilegível" });
    expect(res.body.itens[0]).not.toHaveProperty("comprovante");
    expect(res.body.itens[0]).not.toHaveProperty("conferencia");
});
