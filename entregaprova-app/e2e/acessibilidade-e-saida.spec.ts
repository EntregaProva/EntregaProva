import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { registrarCanhotoFixture } from "./canhoto-fixture";

async function entrarNoPortal(page: Page, email = "seed-driver-a1@example.test") {
  await page.goto("/");
  await page.getByRole("button", { name: "Acessar plataforma" }).click();
  await page.getByLabel("E-mail", { exact: true }).fill(email);
  await page.getByLabel("Senha", { exact: true }).fill("Teste@123");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page.getByRole("button", { name: "Sair", exact: true })).toBeVisible();
}

test("oculta as legendas e conserva o indicador de conexão e os títulos das telas", async ({ page }) => {
  await entrarNoPortal(page);
  await expect(page.getByRole("status", { name: "API conectada" })).toBeVisible();
  await expect(page.locator(".api-status-label")).toHaveCSS("clip-path", "inset(50%)");

  await page.goto("/capturar");
  await expect(page.getByRole("heading", { name: "Capturar comprovante" })).toBeVisible();
  await expect(page.getByText(/^jornada 2$/i)).toHaveCount(0);
  await page.getByRole("button", { name: "Sair", exact: true }).click();

  await expect(page.getByRole("button", { name: "Sair", exact: true })).toHaveCount(0);
  await entrarNoPortal(page, "seed-operator-a@example.test");
  await page.goto("/importar");
  await expect(page.getByRole("heading", { name: "Importar XML" })).toBeVisible();
  await expect(page.getByText(/^jornada 1$/i)).toHaveCount(0);
  await page.goto("/conferir");
  await expect(page.getByRole("heading", { name: "Conferir comprovante" })).toBeVisible();
  await expect(page.getByText(/^jornada 3$/i)).toHaveCount(0);
});

test("aplica os temas aos cartões, ao menu e à tabela de entregas", async ({ page, request }) => {
  const destinatario = "Cliente sintético do tema escuro";
  await registrarCanhotoFixture(request, destinatario);
  await page.emulateMedia({ colorScheme: "light" });
  await entrarNoPortal(page);
  const sidebar = page.locator(".sidebar");
  const topbar = page.locator(".topbar");
  const metric = page.locator(".overview-metric").first();
  const recent = page.getByRole("region", { name: "Entregas recentes" });
  const actions = page.getByRole("complementary", { name: "Ações da sua rotina" });
  const trigger = page.getByRole("button", { name: "Acessibilidade" });
  const settings = page.getByRole("dialog", { name: "Acessibilidade" });
  await expect(metric).toHaveCSS("background-color", "rgb(255, 255, 255)");

  await trigger.click();
  await settings.getByLabel("Aparência").selectOption("dark");
  await settings.getByRole("button", { name: "Fechar" }).click();
  for (const surface of [sidebar, metric, recent, actions]) {
    await expect(surface).toHaveCSS("background-color", "rgb(23, 35, 55)");
  }
  await expect(topbar).toHaveCSS("background-color", "rgb(17, 25, 37)");
  await expect(page.locator(".overview-welcome")).toHaveCSS("background-color", "rgb(23, 35, 55)");
  await expect(recent.getByText(destinatario, { exact: true }).first()).toBeVisible();
  expect((await new AxeBuilder({ page }).include([".sidebar", ".main"]).withRules(["color-contrast"]).analyze()).violations)
    .toEqual([]);

  await page.getByRole("button", { name: "Ver lista completa" }).click();
  await expect(page.locator(".deliveries-panel")).toHaveCSS("background-color", "rgb(23, 35, 55)");
  await expect(page.locator(".deliveries-panel thead")).toHaveCSS("background-color", "rgb(34, 48, 73)");
  await expect(page.locator(".stat-icon.green-bg")).toHaveCSS("background-color", "rgb(32, 57, 47)");
  await page.reload();
  await expect(page.locator(".sidebar")).toHaveCSS("background-color", "rgb(23, 35, 55)");

  await trigger.click();
  await settings.getByLabel("Aparência").selectOption("contrast");
  await expect(settings).toHaveCSS("background-color", "rgb(0, 0, 0)");
  await settings.getByLabel("Aparência").selectOption("auto");
  await settings.getByRole("button", { name: "Fechar" }).click();
  await expect(sidebar).toHaveCSS("background-color", "rgb(255, 255, 255)");
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(sidebar).toHaveCSS("background-color", "rgb(23, 35, 55)");
});

test("aplica aparência e permite desistir antes de apagar rascunhos na saída", async ({ page, context }) => {
  await entrarNoPortal(page);
  const exit = page.getByRole("button", { name: "Sair", exact: true });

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
