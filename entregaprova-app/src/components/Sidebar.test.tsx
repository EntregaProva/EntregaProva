import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { AppRole } from "../auth/roleSession.ts";
import type { View } from "../views.ts";
import Sidebar from "./Sidebar.tsx";

describe("navegação do portal", () => {
  it.each<{ role: AppRole; views: View[] }>([
    { role: "admin", views: ["visao", "entregas", "importar", "capturar", "conferir", "pendencias", "pacotes", "usuarios"] },
    { role: "operator", views: ["visao", "entregas", "importar", "conferir", "pacotes"] },
    { role: "driver", views: ["visao", "entregas", "capturar"] },
    { role: "financeiro", views: ["pendencias", "pacotes"] },
  ])("renderiza os destinos e marca a página atual para $role", ({ role, views }) => {
    const active = role === "financeiro" ? "pendencias" : "entregas";
    const markup = renderToStaticMarkup(<Sidebar role={role} view={active} onNavigate={() => undefined} />);
    const nav = markup.match(/<nav\b[^>]*>(.*?)<\/nav>/)?.[1];
    expect(Array.from(nav?.matchAll(/href="\/([^"]+)"/g) ?? [], ([, view]) => view)).toEqual(views);
    expect(nav).toMatch(new RegExp(`href="/${active}"[^>]*aria-current="page"`));
    expect(markup).toContain(`class="brand" href="/${views[0]}"`);
    expect(nav?.match(/aria-current="page"/g)).toHaveLength(1);
    expect(markup).toContain('aria-expanded="false" aria-controls="app-navigation"');
    expect(markup).toContain('<nav id="app-navigation"');
  });
});
