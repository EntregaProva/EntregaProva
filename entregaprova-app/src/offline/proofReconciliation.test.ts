import { beforeEach, expect, it, vi } from "vitest";
import { ApiError } from "../api/client.ts";
import { getDelivery, sendProof } from "../api/deliveries.ts";
import { reconcileProof } from "./proofReconciliation.ts";

vi.mock("../firebase.ts", () => ({ auth: {} }));
vi.mock("../api/deliveries.ts", () => ({ getDelivery: vi.fn(), sendProof: vi.fn() }));

const post = vi.mocked(sendProof);
const get = vi.mocked(getDelivery);
const proof = {
  deliveryId: "entrega", receiverName: "Ana", capturedAt: "2026-12-05T12:00:00Z",
  idempotencyKey: "chave-original", photo: new File(["jpeg"], "foto.jpg", { type: "image/jpeg" }),
};
const options = {
  signal: new AbortController().signal,
  session: { uid: "motorista", tenantId: "empresa", role: "driver" },
};
const receipt = { id: proof.deliveryId, status: "COMPROVADO" as const, message: "Comprovante registrado" };

beforeEach(() => { post.mockReset(); get.mockReset(); });

it("repete a chave e a foto após perder a resposta, mesmo quando a assinatura continua indisponível", async () => {
  const connection = new ApiError(0, "Sem conexão");
  post.mockRejectedValueOnce(connection).mockResolvedValueOnce({
    ...receipt, comprovante: { arquivoDisponivel: false, arquivoUrl: null, statusArquivo: "STORAGE_INDISPONIVEL" },
  });
  await expect(reconcileProof(proof, options)).rejects.toBe(connection);
  await expect(reconcileProof(proof, options)).resolves.toEqual({ kind: "confirmed", photoAvailable: false });
  expect(post.mock.calls).toEqual([[proof, options], [proof, options]]);
  expect(get).not.toHaveBeenCalled();
});

it("reconhece a confirmação com URL disponível em uma resposta anterior ao diagnóstico estruturado", async () => {
  post.mockResolvedValue({ ...receipt, comprovante: { arquivoUrl: "https://storage.example/foto" } });
  await expect(reconcileProof(proof, options)).resolves.toEqual({ kind: "confirmed", photoAvailable: true });
});

it.each(["COMPROVADO", "CONFERIDO"] as const)("encerra a pendência em %s sem confirmar o arquivo local", async status => {
  post.mockRejectedValue(new ApiError(409, "Estado alterado", "ESTADO_ENTREGA_INCOMPATIVEL"));
  get.mockResolvedValue({ id: proof.deliveryId, status, invoiceNumber: "", accessKey: "", recipient: "", createdAt: "" });
  await expect(reconcileProof(proof, options)).resolves.toEqual({ kind: "other-proof" });
  expect(get).toHaveBeenCalledWith(proof.deliveryId, { signal: options.signal, session: options.session });
});

it("aceita o conflito legado de estado e propaga um erro temporário ao consultar o detalhe", async () => {
  post.mockRejectedValue(new ApiError(409, "Estado da entrega não permite novo comprovante"));
  const failure = new ApiError(503, "Temporariamente indisponível");
  get.mockRejectedValue(failure);
  await expect(reconcileProof(proof, options)).rejects.toBe(failure);
});

it.each([
  new ApiError(409, "Idempotency-Key já usada para outra operação"),
  new ApiError(409, "Reserva de upload alterada", "RESERVA_UPLOAD_ALTERADA"),
  new ApiError(410, "Outra operação indisponível"),
])("preserva o erro %s sem confundi-lo com uma entrega confirmada", async error => {
  post.mockRejectedValue(error);
  await expect(reconcileProof(proof, options)).rejects.toBe(error);
  expect(get).not.toHaveBeenCalled();
});

it("reconhece somente o 410 legado emitido após o registro da mesma tentativa", async () => {
  post.mockRejectedValue(new ApiError(410, "Arquivo do comprovante não está mais disponível"));
  await expect(reconcileProof(proof, options)).resolves.toEqual({ kind: "confirmed", photoAvailable: false });
});

it("mantém a tentativa na fila se a API devolver o recibo de outra entrega", async () => {
  post.mockResolvedValue({ ...receipt, id: "outra-entrega", comprovante: {} });
  await expect(reconcileProof(proof, options)).rejects.toMatchObject({ status: 502 });
});
