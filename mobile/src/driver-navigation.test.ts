import assert from "node:assert/strict";
import test from "node:test";
import { activeDriverTab, backFromDriverScreen, type DriverScreen } from "./driver-navigation.ts";
import type { Delivery } from "./delivery-contract";

const delivery: Delivery = { id: "fixture", chaveNFe: "", criadoEm: "2026-12-05T12:00:00.000Z", status: "REJEITADO" };

test("volta da captura atribuída ao detalhe e à lista que abriu a entrega", () => {
  for (const from of ["overview", "deliveries", "eligible"] as const) {
    const screen: DriverScreen = { kind: "proof", delivery, from };
    const detail = backFromDriverScreen(screen);
    assert.deepEqual(detail, { kind: "detail", delivery, from });
    assert.deepEqual(backFromDriverScreen(detail), { kind: from });
    assert.equal(activeDriverTab(detail), from === "eligible" ? "capture" : from);
  }
});

test("mantém a aba de captura até voltar ao painel inicial", () => {
  const chooser = backFromDriverScreen({ kind: "standalone" });
  assert.deepEqual(chooser, { kind: "capture" });
  assert.equal(activeDriverTab(chooser), "capture");
  assert.deepEqual(backFromDriverScreen(chooser), { kind: "overview" });
});
