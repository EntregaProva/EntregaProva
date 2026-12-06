import { expect, it, vi } from "vitest";
import source from "./service-worker.js?raw";

function fixture() {
  const handlers = new Map<string, (event: unknown) => void>();
  const self = {
    addEventListener: (name: string, listener: (event: unknown) => void) => handlers.set(name, listener),
    location: { origin: "https://entregaprova.example" },
    skipWaiting: vi.fn().mockResolvedValue(undefined),
  };
  const shell = new Response("shell");
  const match = vi.fn().mockResolvedValue(shell);
  const cache = { open: vi.fn().mockResolvedValue({ match }) };
  const fetch = vi.fn();
  const script = source.replace('"__CACHE_VERSION__"', '"1"')
    .replace('"__PRECACHE_FILES__"', '["/","/conta.html","/assets/index.js"]');
  new Function("self", "caches", "fetch", script)(self, cache, fetch);
  return { handlers, match, fetch, self, shell };
}

it("responde com o shell da mesma revisão em um link direto e exclui a API", async () => {
  const { handlers, match, fetch, shell } = fixture();
  const request = {
    method: "GET", mode: "navigate", url: "https://entregaprova.example/capturar/123",
    headers: new Headers({ Accept: "text/html" }),
  };
  const respondWith = vi.fn();
  handlers.get("fetch")?.({ request, respondWith });
  await expect(respondWith.mock.calls[0][0]).resolves.toBe(shell);
  expect(match).toHaveBeenCalledWith("/", { ignoreVary: true });
  expect(fetch).not.toHaveBeenCalled();
  respondWith.mockClear();
  handlers.get("fetch")?.({ request: { ...request, url: "https://entregaprova.example/api/v1/entregas" }, respondWith });
  expect(respondWith).not.toHaveBeenCalled();
  handlers.get("fetch")?.({ request: { ...request, headers: new Headers({ Authorization: "Bearer token" }) }, respondWith });
  expect(respondWith).not.toHaveBeenCalled();
});

it("abre o documento público de conta pelo caminho original mesmo com consulta e âncora", async () => {
  const { handlers, match, fetch } = fixture();
  const document = new Response("conta");
  match.mockResolvedValue(document);
  const request = {
    method: "GET", mode: "navigate", url: "https://entregaprova.example/conta.html?origem=portal#suporte",
    headers: new Headers({ Accept: "text/html" }),
  };
  const respondWith = vi.fn();
  handlers.get("fetch")?.({ request, respondWith });
  await expect(respondWith.mock.calls[0][0]).resolves.toBe(document);
  expect(match).toHaveBeenCalledWith("/conta.html", { ignoreVary: true });
  expect(fetch).not.toHaveBeenCalled();
});

it("ativa a revisão em espera por mensagem explícita", () => {
  const { handlers, self } = fixture();
  const waitUntil = vi.fn();
  expect(self.skipWaiting).not.toHaveBeenCalled();
  handlers.get("message")?.({ data: { type: "SKIP_WAITING" }, waitUntil });
  expect(self.skipWaiting).toHaveBeenCalledOnce();
  expect(waitUntil).toHaveBeenCalledOnce();
});

it("serve módulos públicos da entrada de precache independentemente dos cabeçalhos do navegador", async () => {
  const { handlers, match, fetch, shell } = fixture();
  const request = {
    method: "GET", mode: "cors", url: "https://entregaprova.example/assets/index.js",
    headers: new Headers({ Origin: "https://entregaprova.example" }),
  };
  const respondWith = vi.fn();
  handlers.get("fetch")?.({ request, respondWith });
  await expect(respondWith.mock.calls[0][0]).resolves.toBe(shell);
  expect(match).toHaveBeenCalledWith("/assets/index.js", { ignoreVary: true });
  expect(fetch).not.toHaveBeenCalled();
});
