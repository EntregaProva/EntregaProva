import assert from "node:assert/strict";
import test from "node:test";
import { apiResponseError, deliveryListPath, isProofSizeAllowed, proofAttempt, rejectionReason, searchDeliveries, type Delivery } from "./delivery-contract.ts";

test("usa o cursor informado pela API na próxima página", () => {
  const cursor = "1".repeat(44);
  assert.equal(deliveryListPath(null), "/deliveries");
  assert.equal(deliveryListPath(cursor), `/deliveries?cursor=${cursor}`);
  assert.equal(deliveryListPath(null, "PENDENTE"), "/deliveries?status=PENDENTE");
  assert.equal(deliveryListPath("v1.token", "REJEITADO"), "/deliveries?cursor=v1.token&status=REJEITADO");
});

test("busca por chave, NF-e, destinatário e identificação avulsa sem diferenciar acentos", () => {
  const common = { status: "PENDENTE", criadoEm: "2026-12-05T12:00:00.000Z" } as const;
  const byKey = { ...common, id: "nfe", numeroNF: "87", chaveNFe: "1".repeat(44), destinatario: "Mercado Ipê" };
  const standalone = { ...common, id: "avulso", chaveNFe: "", identificacaoDocumento: "Canhoto Rota B" };
  const items: Delivery[] = [byKey, standalone];
  assert.deepEqual(searchDeliveries(items, "  ipE "), [byKey]);
  assert.deepEqual(searchDeliveries(items, "87"), [byKey]);
  assert.deepEqual(searchDeliveries(items, byKey.chaveNFe), [byKey]);
  assert.deepEqual(searchDeliveries(items, "rota b"), [standalone]);
  assert.equal(searchDeliveries(items, "   "), items);
});

test("lê o motivo da lista e do detalhe somente para entregas rejeitadas", () => {
  assert.equal(rejectionReason({ status: "REJEITADO", motivoRejeicao: "Cortado" }), "Cortado");
  assert.equal(rejectionReason({ status: "REJEITADO", conferencia: { motivoRejeicao: "Ilegível" } }), "Ilegível");
  assert.equal(rejectionReason({ status: "REJEITADO", conferencia: null }), undefined);
  assert.equal(rejectionReason({ status: "COMPROVADO", motivoRejeicao: "Antigo" }), undefined);
});

test("aceita o limite exato do arquivo e bloqueia arquivo vazio ou maior", () => {
  assert.equal(isProofSizeAllowed(0), false);
  assert.equal(isProofSizeAllowed(299_999), true);
  assert.equal(isProofSizeAllowed(300_000), true);
  assert.equal(isProofSizeAllowed(300_001), false);
});

test("mantém mensagens específicas para permissão, sessão, tamanho e conflito definitivo", () => {
  assert.match(apiResponseError(401, null).message, /sessão expirou/);
  assert.match(apiResponseError(403, null).message, /não tem acesso/);
  assert.match(apiResponseError(413, null).message, /300 KB/);
  const permanent = apiResponseError(409, { error: "Estado da entrega não permite novo comprovante" });
  assert.equal(permanent.message, "Estado da entrega não permite novo comprovante");
  assert.equal(permanent.retrySameProof, false);
  assert.equal(apiResponseError(503, { error: "detalhe interno" }).message, "Não foi possível concluir a solicitação. Tente novamente.");
});

test("preserva a mesma tentativa nos dois conflitos transitórios e troca a chave se o nome mudar", () => {
  const original = proofAttempt(null, "Maria da Silva", () => "chave-original");
  for (const code of ["UPLOAD_EM_ANDAMENTO", "RESERVA_UPLOAD_ALTERADA"]) {
    const error = apiResponseError(409, { code });
    assert.equal(error.retrySameProof, true);
    assert.match(error.message, /Tentar novamente/);
  }
  assert.equal(proofAttempt(original, "Maria da Silva", () => "chave-incorreta"), original);
  assert.deepEqual(proofAttempt(original, "Ana da Silva", () => "chave-nova"), {
    receiver: "Ana da Silva", key: "chave-nova",
  });
});
