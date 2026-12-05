import { expect, it } from "vitest";
import { parseRoute, routePath } from "./routing.ts";

const delivery = "35231012345678000195550010000001011234567891";

it.each(["entregas", "capturar", "conferir"] as const)("recupera o ID de uma abertura direta em %s", (view) => {
  expect(parseRoute(routePath(view, delivery))).toEqual({ view, deliveryId: delivery });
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
  expect(parseRoute("/api/entregas")).toBeNull();
});
