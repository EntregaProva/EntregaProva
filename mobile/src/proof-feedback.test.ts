import assert from "node:assert/strict";
import test from "node:test";
import { signalFeedback, type ProofFeedback } from "./proof-feedback.ts";

test("dispara apenas os canais de retorno que estão ativos", () => {
  const calls: string[] = [];
  const play = (event: ProofFeedback) => { calls.push("som " + event); };
  const vibrate = (event: ProofFeedback) => { calls.push("vibração " + event); };

  signalFeedback("camera", { sound: false, vibration: false }, play, vibrate);
  signalFeedback("captured", { sound: true, vibration: false }, play, vibrate);
  signalFeedback("sent", { sound: false, vibration: true }, play, vibrate);
  signalFeedback("error", { sound: true, vibration: true }, play, vibrate);

  assert.deepEqual(calls, ["som captured", "vibração sent", "som error", "vibração error"]);
});

test("isola falhas síncronas e assíncronas dos canais de retorno", async () => {
  let vibrationStarted = false;
  assert.doesNotThrow(() => signalFeedback("captured", { sound: true, vibration: true }, () => {
    throw new Error("Som indisponível");
  }, async () => {
    vibrationStarted = true;
    throw new Error("Vibração indisponível");
  }));
  await Promise.resolve();
  assert.equal(vibrationStarted, true);
});
