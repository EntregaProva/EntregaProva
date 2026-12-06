import assert from "node:assert/strict";
import { test } from "node:test";
import type { QueuedCapture } from "./capture-drafts.ts";
import { attemptKey, nextCapture, retryDate } from "./proof-outbox.ts";

function sample(id: string, capturedAt: string, retryAt = 0, pending = true): QueuedCapture {
  return { id, draft: {
    shot: { uri: "fixture", width: 100, height: 100, capturedAt },
    receiver: "Teste", document: "", recipient: "", date: "", pending, retryAt,
    linkedAttempt: { receiver: "Teste", key: `envio-${id}` },
  } };
}

test("escolhe o rascunho elegível mais antigo e preserva a chave após a espera", () => {
  const waiting = sample("1", "2026-12-02", 20_000);
  const ready = sample("2", "2026-12-03");
  const interrupted = sample("3", "2026-12-01", 0, false);
  const entries = [ready, interrupted, waiting];
  assert.equal(nextCapture(entries, 10_000, false), ready);
  assert.equal(nextCapture(entries, 10_000, true), waiting);
  assert.equal(attemptKey(nextCapture(entries, 21_000, false)!), "envio-1");
  assert.equal(nextCapture([interrupted], 21_000, true), undefined);
});

test("aplica o backoff de 5 segundos até o limite de um minuto", () => {
  assert.equal(retryDate(1, 10_000), 15_000);
  assert.equal(retryDate(2, 10_000), 20_000);
  assert.equal(retryDate(50, 10_000), 70_000);
});
