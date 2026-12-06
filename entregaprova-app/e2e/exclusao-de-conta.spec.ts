import { expect, test } from "@playwright/test";

test("abre a solicitação pela página pública e recupera o mesmo protocolo", async ({ page }) => {
  await page.goto("/conta.html");
  await page.getByRole("link", { name: "Entrar e solicitar exclusão" }).click();
  await page.getByRole("button", { name: "Acessar plataforma" }).click();
  await page.getByLabel("E-mail", { exact: true }).fill("seed-driver-a2@example.test");
  await page.getByLabel("Senha", { exact: true }).fill("Teste@123");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();

  const dialog = page.getByRole("dialog", { name: "Exclusão da conta" });
  await dialog.getByLabel("Confirme sua senha").fill("Teste@123");
  await dialog.getByRole("button", { name: "Solicitar exclusão" }).click();
  const protocol = dialog.getByText(/Protocolo [0-9a-f-]{36}/);
  await expect(protocol).toBeVisible();
  const saved = await protocol.textContent();
  await dialog.getByRole("button", { name: "Fechar" }).click();
  await page.getByRole("button", { name: "Conta e privacidade" }).click();
  await expect(protocol).toHaveText(saved ?? "");
});
