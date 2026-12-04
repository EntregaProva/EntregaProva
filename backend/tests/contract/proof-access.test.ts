import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { ProofObjectMissingError } from "../../src/services/proof-storage.js";
import { fixture, jpeg, key, path } from "../helpers.js";

const arquivoPath = `${path()}/proofs/teste`;
const metadados = { recebedorNome: "Ana", dataHoraEntrega: "2026-12-04T12:00:00.000Z" };

function entregaComprovada(comprovante?: object) {
  const f = fixture();
  f.documents.set(path(), {
    chaveNFe: key, numeroNF: "1", destinatario: "Destinatário", status: "COMPROVADO", driverId: "driver-a",
    comprovante, uploadLease: { owner: "reserva-interna" },
  });
  const detalhe = (token = "operator") => request(f.app).get(`/api/v1/deliveries/${key}`).auth(token, { type: "bearer" });
  return { ...f, detalhe };
}

describe("acesso à mídia no detalhe da entrega", () => {
  it("preserva o XML e sinaliza a falta do arquivo em registros legados", async () => {
    for (const comprovante of [undefined, metadados]) {
      const f = entregaComprovada(comprovante);
      const resposta = await f.detalhe();
      expect(resposta.status).toBe(200);
      expect(resposta.body).toMatchObject({ numeroNF: "1", destinatario: "Destinatário", comprovante: {
        ...comprovante, statusArquivo: "SEM_ARQUIVO", arquivoDisponivel: false, arquivoUrl: null, expiraEm: null,
      } });
      expect(f.sign).not.toHaveBeenCalled();
    }
  });

  it("distingue objeto removido de objeto disponível e preserva os metadados", async () => {
    const f = entregaComprovada({ ...metadados, arquivoPath });
    const ausente = await f.detalhe();
    expect(ausente.status).toBe(200);
    expect(ausente.body.comprovante).toEqual({ ...metadados, statusArquivo: "ARQUIVO_AUSENTE",
      arquivoDisponivel: false, arquivoUrl: null, expiraEm: null });
    expect(f.sign).not.toHaveBeenCalled();

    f.objects.set(arquivoPath, jpeg);
    const disponivel = await f.detalhe();
    expect(disponivel.body.comprovante).toEqual({ ...metadados, statusArquivo: "DISPONIVEL",
      arquivoDisponivel: true, arquivoUrl: expect.stringMatching(/^https:\/\//), expiraEm: expect.any(String) });
    expect(Date.parse(disponivel.body.comprovante.expiraEm)).toBeGreaterThan(Date.now());
    expect(disponivel.body).not.toHaveProperty("uploadLease");

    f.sign.mockRejectedValueOnce(new ProofObjectMissingError("objeto removido durante a assinatura"));
    expect((await f.detalhe()).body.comprovante.statusArquivo).toBe("ARQUIVO_AUSENTE");
  });

  it.each(["exists", "signedUrl"] as const)("mantém o detalhe e permite rejeitar quando %s falha", async (etapa) => {
    const f = entregaComprovada({ ...metadados, arquivoPath });
    f.objects.set(arquivoPath, jpeg);
    vi.spyOn(f.deps.proofStorage, etapa).mockRejectedValueOnce(new Error("diagnóstico interno"));
    const resposta = await f.detalhe();
    expect(resposta.status).toBe(200);
    expect(resposta.body.comprovante).toEqual({ ...metadados, statusArquivo: "STORAGE_INDISPONIVEL",
      arquivoDisponivel: false, arquivoUrl: null, expiraEm: null });
    expect(f.logger.error).toHaveBeenCalledWith({ severity: "ERROR", event: "proof_access_failed",
      requestId: resposta.headers["x-request-id"] });

    const rejeicao = await request(f.app).patch(`/api/v1/deliveries/${key}/check`).auth("operator", { type: "bearer" })
      .send({ aprovado: false, motivoRejeicao: "Solicito reenvio do arquivo" });
    expect(rejeicao.body).toMatchObject({ status: "REJEITADO", conferencia: { motivoRejeicao: "Solicito reenvio do arquivo" } });
  });
});
