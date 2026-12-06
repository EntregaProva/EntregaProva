import { expect, test } from "@playwright/test";

test("mantém a página pública acessível com o service worker ativo e sem rede", async ({ context, page }) => {
  await page.goto("/");
  await page.evaluate(async () => {
    await navigator.serviceWorker.register("/service-worker.js", { updateViaCache: "none" });
    await navigator.serviceWorker.ready;
  });
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));

  await context.setOffline(true);
  const response = await page.goto("/conta.html?origem=portal#suporte");
  expect(response?.fromServiceWorker()).toBe(true);
  await expect(page.getByRole("heading", { name: "Conta, privacidade e suporte", level: 1 })).toBeVisible();
  await expect(page.getByRole("link", { name: "Entrar e solicitar exclusão" })).toBeVisible();
});
