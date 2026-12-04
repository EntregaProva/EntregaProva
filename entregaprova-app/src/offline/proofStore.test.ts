import "fake-indexeddb/auto";
import { beforeEach, expect, it } from "vitest";
import type { RoleSession } from "../auth/roleSession.ts";
import {
  claimProof, enqueueProof, findCachedDelivery, readDeliveryPage, readDraft, readQueue,
  resumeQueue, saveDeliveryPage, saveDraft, settleProof,
} from "./proofStore.ts";

let driver: RoleSession;
let nextId = 0;
const deliveryId = "entrega-1";
const photo = new File(["jpeg"], "canhoto.jpg", { type: "image/jpeg" });

beforeEach(() => {
  driver = { uid: "motorista-" + ++nextId, tenantId: "empresa", role: "driver" };
});

const upload = () => ({
  deliveryId, invoiceNumber: "19", idempotencyKey: "mesma-chave", photo, receiverName: "Ana", capturedAt: "2026-10-31T12:00:00Z",
});

it("persiste a foto e tira o rascunho somente quando a fila assume o envio", async () => {
  await saveDraft(driver, { ...upload(), fileName: photo.name });
  const draft = await readDraft(driver, deliveryId);
  expect(await draft?.photo?.text()).toBe("jpeg");
  expect(draft?.receiverName).toBe("Ana");
  await expect(enqueueProof(driver, upload())).resolves.toBe(true);
  await expect(readDraft(driver, deliveryId)).resolves.toBeUndefined();
  await expect(enqueueProof(driver, { ...upload(), idempotencyKey: "outra" })).resolves.toBe(false);
  await saveDraft(driver, { ...upload(), fileName: photo.name });
  await expect(readDraft(driver, deliveryId)).resolves.toBeUndefined();
  expect((await readQueue(driver))[0].idempotencyKey).toBe("mesma-chave");
});

it("só uma aba assume a fila e nova tentativa conserva chave e foto", async () => {
  await enqueueProof(driver, upload());
  const [a, b] = await Promise.all([claimProof(driver, "aba-a", 100), claimProof(driver, "aba-b", 100)]);
  expect(Boolean(a) === Boolean(b)).toBe(false);
  const owner = (a ?? b)?.lease?.owner ?? "";
  await expect(settleProof(driver, deliveryId, "sem-reserva", { sent: true })).resolves.toBe(false);
  await settleProof(driver, deliveryId, owner, { sent: false, nextAttemptAt: 1000, warning: "Sem sinal" });
  await expect(claimProof(driver, "retry", 500)).resolves.toBeUndefined();
  const retry = await claimProof(driver, "retry", 1000);
  expect(retry?.idempotencyKey).toBe("mesma-chave");
  expect(retry?.photo.type).toBe("image/jpeg");
  expect(await retry?.photo.text()).toBe("jpeg");
  await expect(settleProof(driver, deliveryId, "retry", { sent: true })).resolves.toBe(true);
  await expect(readQueue(driver)).resolves.toEqual([]);
});

it("preserva rascunhos e fila por usuário e empresa e separa listas por papel", async () => {
  const item = {
    id: deliveryId, invoiceNumber: "19", accessKey: "1", recipient: "Empresa", status: "PENDENTE" as const, createdAt: "",
    proof: { photoUrl: "https://example.com/?credencial=privada", fileStatus: "DISPONIVEL" as const, receiverName: "Ana", capturedAt: "" },
  };
  await saveDeliveryPage(driver, "PENDENTE", null, { items: [item], nextCursor: "segunda-pagina" });
  const page = await readDeliveryPage(driver, "PENDENTE", null);
  expect(page?.items[0]).not.toHaveProperty("proof");
  expect(page?.nextCursor).toBe("segunda-pagina");
  expect(await findCachedDelivery(driver, deliveryId)).toMatchObject({ id: deliveryId });
  await expect(findCachedDelivery({ ...driver, role: "admin" }, deliveryId)).resolves.toBeUndefined();
  await enqueueProof(driver, upload());
  for (const other of [{ ...driver, uid: "outro" }, { ...driver, tenantId: "outra" }]) {
    await expect(readQueue(other)).resolves.toEqual([]);
    await expect(readDeliveryPage(other, "PENDENTE", null)).resolves.toBeUndefined();
  }
  await claimProof(driver, "a");
  await settleProof(driver, deliveryId, "a", { sent: true });
  expect((await readDeliveryPage(driver, "PENDENTE", null))?.items).toEqual([]);
});

it("reconectar mantém a pausa explícita, enquanto a ação manual retoma", async () => {
  await enqueueProof(driver, upload());
  await claimProof(driver, "a", 1);
  await settleProof(driver, deliveryId, "a", { sent: false, nextAttemptAt: 100, paused: true });
  await resumeQueue(driver, false);
  await expect(claimProof(driver, "b", 200)).resolves.toBeUndefined();
  await resumeQueue(driver);
  const next = await claimProof(driver, "b", 200);
  expect(next?.idempotencyKey).toBe("mesma-chave");
});
