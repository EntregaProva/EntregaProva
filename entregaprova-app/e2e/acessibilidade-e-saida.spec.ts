import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test("aplica aparência e permite desistir antes de apagar rascunhos na saída", async ({ page, context }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Acessar plataforma" }).click();
  await page.getByLabel("E-mail", { exact: true }).fill("seed-driver-a1@example.test");
  await page.getByLabel("Senha", { exact: true }).fill("Teste@123");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  const exit = page.getByRole("button", { name: "Sair", exact: true });
  await expect(exit).toBeVisible();

  await page.setViewportSize({ width: 320, height: 820 });
  await page.getByRole("button", { name: "Acessibilidade" }).click();
  const settings = page.getByRole("dialog", { name: "Acessibilidade" });
  await settings.getByLabel("Aparência").selectOption("contrast");
  await settings.getByLabel("Tamanho do texto").selectOption("extra");
  await expect(page.locator("html")).toHaveAttribute("data-appearance", "contrast");
  const audit = await new AxeBuilder({ page }).include(".accessibility-settings")
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(audit.violations).toEqual([]);
  await settings.getByRole("button", { name: "Fechar" }).click();
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-font-size", "extra");
  await expect(exit).toBeVisible();

  const draft = await page.evaluate(async (create) => {
    const entryModule = "/src/offline/proofStore.ts";
    const { saveDraft, countOfflineProofs } = await import(entryModule);
    const session = { uid: "seed-driver-a1", tenantId: "tenant-a", role: "driver" };
    if (create) await saveDraft(session, {
      deliveryId: "canhoto-sintetico",
      photo: new Blob(["sintético"], { type: "image/jpeg" }),
      fileName: "sintetico.jpg",
      capturedAt: new Date().toISOString(),
      receiverName: "Recebedor sintético",
    });
    return countOfflineProofs(session);
  }, true);
  expect(draft).toBe(1);

  const second = await context.newPage();
  await second.goto("/");
  await expect(second.getByRole("button", { name: "Sair", exact: true })).toBeVisible();
  let warning = "";
  page.once("dialog", async dialog => { warning = dialog.message(); await dialog.dismiss(); });
  await exit.click();
  await expect.poll(() => warning).toContain("1 comprovante pendente");
  await expect(exit).toBeVisible();

  page.once("dialog", dialog => dialog.accept());
  await exit.click();
  await expect(page.getByRole("button", { name: "Acessar plataforma" })).toBeVisible();
  await expect(second.getByRole("button", { name: "Acessar plataforma" })).toBeVisible();
  const remaining = await page.evaluate(async () => {
    const entryModule = "/src/offline/proofStore.ts";
    const { countOfflineProofs } = await import(entryModule);
    return countOfflineProofs({ uid: "seed-driver-a1", tenantId: "tenant-a", role: "driver" });
  });
  expect(remaining).toBe(0);
});
