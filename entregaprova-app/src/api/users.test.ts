import { beforeEach, expect, it, vi } from "vitest";
import { ApiError, apiFetch } from "./client.ts";
import { searchDrivers } from "./users.ts";

vi.mock("../firebase.ts", () => ({ auth: {} }));
vi.mock("./client.ts", async (importOriginal) => ({
  ...await importOriginal<typeof import("./client.ts")>(),
  apiFetch: vi.fn(),
}));

const fetch = vi.mocked(apiFetch);
const signal = new AbortController().signal;

beforeEach(() => { fetch.mockReset(); });

it("busca por e-mail com caracteres especiais e encaminha o sinal de cancelamento", async () => {
  const items = [{ uid: "driver-1", nome: "Érica Souza", email: "erica+entregas@example.test" }];
  fetch.mockResolvedValue({ itens: items });
  await expect(searchDrivers("  erica+entregas@example.test ", signal)).resolves.toEqual(items);
  expect(fetch).toHaveBeenCalledWith("/usuarios/motoristas?q=erica%2Bentregas%40example.test", { signal, cache: "no-store" });
});

it("distingue lista vazia de erro ou resposta inválida", async () => {
  fetch.mockResolvedValueOnce({ itens: [] });
  await expect(searchDrivers("desconhecido", signal)).resolves.toEqual([]);
  fetch.mockRejectedValueOnce(new ApiError(503, "Indisponível"));
  await expect(searchDrivers("Ana", signal)).rejects.toMatchObject({ status: 503 });
  fetch.mockResolvedValueOnce({});
  await expect(searchDrivers("Ana", signal)).rejects.toMatchObject({ status: 502 });
});
