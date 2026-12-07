import path from "node:path";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss(), {
    name: "entregaprova-service-worker",
    apply: "build",
    generateBundle: {
      order: "post",
      handler(_options, bundle) {
        const template = readFileSync(new URL("./src/service-worker.js", import.meta.url), "utf8");
        const files = [
          "/", "/conta.html", "/manifest.json", "/logo-entregaprova.png",
          ...["icons", "fonts"].flatMap((directory) =>
            readdirSync(new URL(`./public/${directory}/`, import.meta.url), { withFileTypes: true })
              .filter((entry) => entry.isFile()).map((entry) => `/${directory}/${entry.name}`),
          ),
          ...Object.keys(bundle).filter((name) => name.startsWith("assets/")).map((name) => `/${name}`),
        ].sort();
        const hash = createHash("sha256").update(template);
        for (const file of files) {
          hash.update(file);
          if (!file.startsWith("/assets/")) {
            hash.update(readFileSync(new URL(file === "/" ? "./index.html" : `./public${file}`, import.meta.url)));
          }
        }
        this.emitFile({
          type: "asset",
          fileName: "service-worker.js",
          source: template
            .replace('"__CACHE_VERSION__"', JSON.stringify(hash.digest("hex").slice(0, 16)))
            .replace('"__PRECACHE_FILES__"', JSON.stringify(files)),
        });
      },
    },
  }],
  resolve: {
    alias: { "@": path.resolve(__dirname, "./src") },
  },
  server: {
    host: true, // necessário para abrir de dentro do Docker
    port: 5173,
    watch: { usePolling: true }, // necessário para o Docker no Windows detectar mudanças
  },
});
