import assert from "node:assert/strict";
import test from "node:test";
import { createPreferenceStorage, defaults, normalizePreferences, preferencesKey } from "./accessibility.ts";
import { resolveTheme } from "./accessibility-theme.ts";

test("normaliza cada preferência e aceita somente booleanos para os sinais", () => {
  for (const value of [null, true, [], "escuro", 42]) assert.deepEqual(normalizePreferences(value), defaults);
  assert.deepEqual(normalizePreferences({
    appearance: "__proto__", vision: "tritan", strength: "desconhecida", size: "extra", sound: "true", vibration: true,
  }), { ...defaults, vision: "tritan", size: "extra", vibration: true });
});

test("restaura exatamente a preferência salva na chave do aparelho", async () => {
  const stored = new Map<string, string>();
  const storage = createPreferenceStorage({
    async getItem(key) { return stored.get(key) ?? null; },
    async setItem(key, value) { stored.set(key, value); },
  });
  const value = { ...defaults, appearance: "dark", sound: true } as const;
  assert.deepEqual(await storage.restore(), defaults);
  await storage.save(value);
  assert.deepEqual(await storage.restore(), value);
  assert.equal(stored.get(preferencesKey), JSON.stringify(value));
  stored.set(preferencesKey, "{");
  assert.deepEqual(await storage.restore(), defaults);
});

test("serializa mudanças rápidas e recupera depois de falhas de leitura ou escrita", async () => {
  const calls: string[] = [];
  let finishFirst!: () => void;
  let written = "";
  const firstWrite = new Promise<void>(resolve => { finishFirst = resolve; });
  const storage = createPreferenceStorage({
    async getItem() { throw new Error("Armazenamento indisponível"); },
    async setItem(_key, value) {
      calls.push(value);
      if (calls.length === 1) {
        await firstWrite;
        throw new Error("Falha temporária");
      }
      written = value;
    },
  });
  assert.deepEqual(await storage.restore(), defaults);
  const first = storage.save({ ...defaults, appearance: "dark" });
  const second = storage.save({ ...defaults, appearance: "contrast" });
  await Promise.resolve();
  assert.equal(calls.length, 1);
  finishFirst();
  await Promise.all([first, second]);
  assert.equal(JSON.parse(written).appearance, "contrast");
});

test("segue o tema e o contraste do sistema apenas no automático", () => {
  const automatic = resolveTheme(defaults, "dark", true);
  assert.equal(automatic.mode, "dark");
  assert.equal(automatic.colors.line, automatic.colors.text);
  assert.equal(automatic.colors.muted, automatic.colors.text);
  assert.equal(automatic.statusBar, "light");
  assert.equal(automatic.monochromeLogo, true);
  assert.equal(resolveTheme(defaults, null, false).mode, "light");

  const manual = resolveTheme({ ...defaults, appearance: "light" }, "dark", true);
  assert.equal(manual.mode, "light");
  assert.notEqual(manual.colors.line, manual.colors.text);
  assert.equal(manual.statusBar, "dark");
  assert.equal(manual.monochromeLogo, false);

  const high = resolveTheme({ ...defaults, appearance: "contrast", vision: "deutan" }, "light", false);
  assert.equal(high.colors.background, "#000000");
  assert.equal(high.colors.panel, "#111111");
  assert.equal(high.colors.accent, "#FFFFFF");
  assert.equal(high.colors.onAccent, "#000000");
  assert.equal(high.semantic.error, "#FFFFFF");
});

test("mistura os canais em sRGB com as três intensidades e preserva o texto", () => {
  const protan = { ...defaults, vision: "protan" } as const;
  const mix = (strength: typeof defaults.strength) => resolveTheme({ ...protan, strength }, "light", false);
  assert.equal(mix("mild").semantic.good, "#0B535D");
  assert.equal(mix("medium").semantic.good, "#044A79");
  assert.equal(mix("strong").semantic.good, "#004489");
  assert.equal(mix("strong").colors.good, "#146039");
  for (const [vision, expected] of [["deutan", "#075386"], ["tritan", "#11574A"], ["gray", "#292929"]] as const) {
    assert.equal(resolveTheme({ ...defaults, vision, strength: "strong" }, "dark", false).semantic.good, expected);
  }
  assert.equal(resolveTheme(defaults, "light", false).semantic.good, "#146039");
});

test("aplica a escala do portal à fonte e à entrelinha", () => {
  for (const [size, font, line] of [["normal", 14, 22], ["large", 16.1, 25.3], ["extra", 18.9, 29.7]] as const) {
    const { scaleText } = resolveTheme({ ...defaults, size }, "light", false);
    assert.equal(scaleText(14), font);
    assert.equal(scaleText(22), line);
  }
});
