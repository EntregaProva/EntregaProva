import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

const api = "http://127.0.0.1:3318/api/v1";
const auth = `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST ?? "127.0.0.1:9099"}`;
const photo = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+lmXQAAAAASUVORK5CYII=", "base64",
);

test("abre e rejeita um canhoto avulso registrado pelo motorista", async ({ page, request }) => {
  const login = await request.post(`${auth}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=emulator-key`, {
    data: { email: "seed-driver-a1@example.test", password: "Teste@123", returnSecureToken: true },
  });
  expect(login.ok()).toBe(true);
  const { idToken } = await login.json();
  const document = `Canhoto sintético ${randomUUID()}`;
  const created = await request.post(`${api}/deliveries/proofs`, {
    headers: { Authorization: `Bearer ${idToken}`, "Idempotency-Key": randomUUID() },
    multipart: {
      identificacaoDocumento: document,
      destinatario: "Cliente sintético",
      recebedorNome: "Recebedor sintético",
      dataHoraEntrega: new Date().toISOString(),
      file: { name: "sintetico.png", mimeType: "image/png", buffer: photo },
    },
  });
  expect(created.status()).toBe(200);
  const { id } = await created.json();

  await page.goto("/");
  await page.getByRole("button", { name: "Acessar plataforma" }).click();
  await page.getByLabel("E-mail", { exact: true }).fill("seed-operator-a@example.test");
  await page.getByLabel("Senha", { exact: true }).fill("Teste@123");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page.getByRole("button", { name: "Sair", exact: true })).toBeVisible();

  await page.goto(`/entregas/${id}`);
  await expect(page.getByText("Cliente sintético", { exact: true })).toBeVisible();
  await page.getByRole("main").getByRole("link", { name: "Conferir", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/conferir/${id}$`));
  await expect(page.getByText("Recebedor sintético", { exact: true })).toBeVisible();
  await page.getByLabel(/Motivo da rejeição/).fill("Foto ilegível no teste sintético");
  await page.getByRole("button", { name: "Rejeitar com motivo" }).click();
  await expect(page.getByText("Comprovante rejeitado.", { exact: false })).toBeVisible();
  const detail = await request.get(`${api}/deliveries/${id}`, { headers: { Authorization: `Bearer ${idToken}` } });
  expect(await detail.json()).toMatchObject({
    status: "REJEITADO", conferencia: { motivoRejeicao: "Foto ilegível no teste sintético" },
  });
});
