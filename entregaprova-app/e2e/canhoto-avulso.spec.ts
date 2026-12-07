import { expect, test } from "@playwright/test";
import { api, registrarCanhotoFixture } from "./canhoto-fixture";

test("abre e rejeita um canhoto avulso registrado pelo motorista", async ({ page, request }) => {
  const { id, idToken } = await registrarCanhotoFixture(request);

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
