import assert from "node:assert/strict";
import test from "node:test";
import { receiverSuggestion } from "./receipt-name.ts";

test("sugere um nome ao lado do rótulo ou na linha seguinte", () => {
  assert.equal(receiverSuggestion("NF-e 20\nRecebedor: Maria da Silva"), "Maria da Silva");
  assert.equal(receiverSuggestion("Nome do recebedor\r\nJoão  D’Ávila"), "João D’Ávila");
});

test("deixa o campo para preenchimento manual quando o texto é insuficiente", () => {
  assert.equal(receiverSuggestion("Entrega efetuada\nMaria da Silva"), null);
  assert.equal(receiverSuggestion("Recebedor:\nCPF 000.000.000-00"), null);
  assert.equal(receiverSuggestion("Recebedor:\nAssinatura do recebedor"), null);
});
