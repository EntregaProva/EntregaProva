import type { DocumentSnapshot } from "firebase-admin/firestore";
import { expect, it } from "vitest";
import { authorizeDeliveryData, awaitingProof, requireProofForReview } from "../../src/services/delivery-state.js";
import type { AuthenticatedUser } from "../../src/middlewares/auth.middleware.js";

const data = { driverId: "motorista-a", status: "PENDENTE" };
const snapshot = (delivery?: typeof data) => ({ data: () => delivery }) as DocumentSnapshot;
const driver: AuthenticatedUser = { uid: "motorista-a", tenantId: "empresa-a", role: "driver" };

it("restringe o motorista à sua entrega e preserva o acesso da operação", () => {
  expect(authorizeDeliveryData(driver, snapshot(data))).toEqual(data);
  const differentDriver = { ...driver, uid: "motorista-b" };
  expect(() => authorizeDeliveryData(differentDriver, snapshot(data))).toThrow(expect.objectContaining({
    status: 403, message: "Entrega não atribuída ao motorista",
  }));
  expect(authorizeDeliveryData({ ...differentDriver, role: "operator" }, snapshot(data))).toEqual(data);
  expect(() => authorizeDeliveryData(driver, snapshot())).toThrow(expect.objectContaining({
    status: 404, message: "Entrega não encontrada",
  }));
});

it.each([
  ["PENDENTE", true, false],
  ["REJEITADO", true, false],
  ["COMPROVADO", false, true],
  ["CONFERIDO", false, false],
  ["", false, false],
  [undefined, false, false],
] as const)("aplica as transições de envio e conferência no estado %s", (status, upload, review) => {
  expect(awaitingProof(status)).toBe(upload);
  if (review) expect(() => requireProofForReview(status)).not.toThrow();
  else expect(() => requireProofForReview(status)).toThrow(expect.objectContaining({
    status: 409, message: "Entrega não está comprovada",
  }));
});
