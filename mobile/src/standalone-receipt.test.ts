import assert from "node:assert/strict";
import test from "node:test";
import { deliveryTitle } from "./delivery-contract.ts";
import { receiptSuggestions } from "./receipt-name.ts";
import { captureDate, captureDateLabel, documentFields, standaloneAttempt } from "./standalone-receipt.ts";

test("prefere a chave da NF-e ao número e extrai o nome independentemente", () => {
  const key = "35261112345678000123550010000000011000000010";
  const grouped = key.match(/.{4}/g)!.join(" ");
  assert.deepEqual(receiptSuggestions(`Nome do recebedor: Maria Silva\nNF-e nº 987\nChave: ${grouped}`),
    { receiver: "Maria Silva", document: key });
  assert.deepEqual(receiptSuggestions("NF nº 987"), { receiver: null, document: "987" });
  assert.deepEqual(receiptSuggestions("CPF: 12345678901\nNF-e: 12345678901"), { receiver: null, document: null });
  assert.deepEqual(documentFields(grouped), { chaveNFe: key });
  assert.deepEqual(documentFields(" Rota B / 87 "), { identificacaoDocumento: "Rota B / 87" });
});

test("mantém segundos e milissegundos da captura e valida data editada no fuso local", () => {
  const original = "2026-12-05T14:26:48.700Z";
  assert.equal(captureDate(captureDateLabel(new Date(original)), original), original);
  assert.equal(captureDate("06/12/2026 10:02", original), new Date(2026, 11, 6, 10, 2).toISOString());
  assert.equal(captureDate("31/02/2026 10:02", original), null);
  assert.equal(captureDate("06/12/2026 24:00", original), null);
});

test("repete a chave para os mesmos dados e renova a tentativa ao corrigir campos", () => {
  const fields = { receiver: "Maria Silva", capturedAt: "2026-12-05T14:26:48.700Z", document: "87", recipient: "Cliente" };
  const first = standaloneAttempt(null, fields, () => "original");
  assert.equal(standaloneAttempt(first, { ...fields }, () => "outra"), first);
  for (const field of Object.keys(fields)) {
    assert.equal(standaloneAttempt(first, { ...fields, [field]: "editado" }, () => "nova").key, "nova");
  }
  assert.equal(deliveryTitle({ chaveNFe: "", identificacaoDocumento: "Rota B / 87" }), "Rota B / 87");
});
