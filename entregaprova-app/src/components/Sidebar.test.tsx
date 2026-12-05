import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { View } from "../views.ts";
import Sidebar from "./Sidebar.tsx";

describe("navegação do portal", () => {
  it.each<{ role: "admin" | "operator" | "driver"; views: View[] }>([
    { role: "admin", views: ["visao", "entregas", "importar", "capturar", "conferir", "usuarios"] },
    { role: "operator", views: ["visao", "entregas", "importar", "conferir"] },
    { role: "driver", views: ["visao", "entregas", "capturar"] },
  ])("renderiza os destinos e marca a página atual para $role", ({ role, views }) => {
    const markup = renderToStaticMarkup(<Sidebar role={role} view="entregas" onNavigate={() => undefined} />);
    const nav = markup.match(/<nav\b[^>]*>(.*?)<\/nav>/)?.[1];
    expect(Array.from(nav?.matchAll(/href="\/([^"]+)"/g) ?? [], ([, view]) => view)).toEqual(views);
    expect(nav).toMatch(/href="\/entregas"[^>]*aria-current="page"/);
    expect(nav?.match(/aria-current="page"/g)).toHaveLength(1);
    expect(markup).toContain('aria-expanded="false" aria-controls="app-navigation"');
    expect(markup).toContain('<nav id="app-navigation"');
  });
});
