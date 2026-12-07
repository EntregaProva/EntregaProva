import { randomUUID } from "node:crypto";
import { expect, type APIRequestContext } from "@playwright/test";

export const api = "http://127.0.0.1:3318/api/v1";
const auth = `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST ?? "127.0.0.1:9099"}`;
const photo = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+lmXQAAAAASUVORK5CYII=", "base64",
);

export async function registrarCanhotoFixture(request: APIRequestContext, destinatario = "Cliente sintético") {
  const login = await request.post(`${auth}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=emulator-key`, {
    data: { email: "seed-driver-a1@example.test", password: "Teste@123", returnSecureToken: true },
  });
  expect(login.ok()).toBe(true);
  const { idToken } = await login.json();
  const created = await request.post(`${api}/deliveries/proofs`, {
    headers: { Authorization: `Bearer ${idToken}`, "Idempotency-Key": randomUUID() },
    multipart: {
      identificacaoDocumento: `Canhoto sintético ${randomUUID()}`,
      destinatario,
      recebedorNome: "Recebedor sintético",
      dataHoraEntrega: new Date().toISOString(),
      file: { name: "sintetico.png", mimeType: "image/png", buffer: photo },
    },
  });
  expect(created.status()).toBe(200);
  const { id } = await created.json();
  return { id, idToken };
}
