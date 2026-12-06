import { expect, it } from "vitest";
import { parseRoute, routePath } from "./routing.ts";

const delivery = "35231012345678000195550010000001011234567891";
const standalone = "avulso_a5ec01c2-2515-4ef1-993e-65ae8c71f017";

it.each(["entregas", "capturar", "conferir"] as const)("recupera o ID de uma abertura direta em %s", (view) => {
  expect(parseRoute(routePath(view, delivery))).toEqual({ view, deliveryId: delivery });
  expect(parseRoute(routePath(view, standalone))).toEqual({ view, deliveryId: standalone });
});

it("reconhece as telas existentes e recusa rotas sem contrato", () => {
  expect(parseRoute("/usuarios")).toMatchObject({ view: "usuarios" });
  expect(parseRoute("/importar/")).toMatchObject({ view: "importar" });
  expect(parseRoute("/pendencias")).toMatchObject({ view: "pendencias" });
  expect(parseRoute("/pacotes")).toMatchObject({ view: "pacotes" });
  expect(parseRoute("/capturar/invalido")).toBeNull();
  expect(parseRoute("/usuarios/" + delivery)).toBeNull();
  expect(parseRoute("/pendencias/" + delivery)).toBeNull();
  expect(parseRoute("/pacotes/" + delivery)).toBeNull();
  expect(parseRoute("/pacotes/" + standalone)).toBeNull();
  expect(parseRoute("/entregas/avulso_invalido")).toBeNull();
  expect(parseRoute("/api/entregas")).toBeNull();
});
