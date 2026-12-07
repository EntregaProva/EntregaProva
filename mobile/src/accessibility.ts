export const appearances = {
  auto: "Automático", light: "Claro", dark: "Escuro", contrast: "Alto contraste",
} as const;
export const visionModes = {
  standard: "Padrão", protan: "Protanopia ou protanomalia", deutan: "Deuteranopia ou deuteranomalia",
  tritan: "Tritanopia ou tritanomalia", gray: "Acromatopsia",
} as const;
export const strengths = { mild: "Leve", medium: "Moderada", strong: "Severa" } as const;
export const sizes = { normal: "Normal", large: "Grande", extra: "Extra grande" } as const;

export interface DisplayPreferences {
  appearance: keyof typeof appearances;
  vision: keyof typeof visionModes;
  strength: keyof typeof strengths;
  size: keyof typeof sizes;
  sound: boolean;
  vibration: boolean;
}

export const defaults: DisplayPreferences = {
  appearance: "auto", vision: "standard", strength: "medium", size: "normal", sound: false, vibration: false,
};

export const preferencesKey = "entregaprova:accessibility";

function choice<T extends Record<string, string>>(value: unknown, options: T, fallback: keyof T): keyof T {
  return typeof value === "string" && Object.hasOwn(options, value) ? value as keyof T : fallback;
}

export function normalizePreferences(value: unknown): DisplayPreferences {
  if (!value || typeof value !== "object" || Array.isArray(value)) return { ...defaults };
  const input = value as Record<string, unknown>;
  return {
    appearance: choice(input.appearance, appearances, defaults.appearance),
    vision: choice(input.vision, visionModes, defaults.vision),
    strength: choice(input.strength, strengths, defaults.strength),
    size: choice(input.size, sizes, defaults.size),
    sound: input.sound === true,
    vibration: input.vibration === true,
  };
}

type PreferenceStorage = {
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<void>;
};

export function createPreferenceStorage(storage: PreferenceStorage) {
  let pending = Promise.resolve();
  return {
    async restore() {
      try {
        const raw = await storage.getItem(preferencesKey);
        return normalizePreferences(raw === null ? null : JSON.parse(raw));
      } catch {
        return { ...defaults };
      }
    },
    save(value: DisplayPreferences) {
      const snapshot = JSON.stringify(value);
      pending = pending.then(() => storage.setItem(preferencesKey, snapshot)).catch(() => {
        // O provedor mantém a preferência ativa enquanto o aplicativo está aberto.
      });
      return pending;
    },
  };
}
