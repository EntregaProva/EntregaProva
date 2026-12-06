export const appearances = { auto: "Automático", light: "Claro", dark: "Escuro", contrast: "Alto contraste" } as const;
export const visionModes = {
  standard: "Padrão",
  protan: "Protanopia ou protanomalia",
  deutan: "Deuteranopia ou deuteranomalia",
  tritan: "Tritanopia ou tritanomalia",
  gray: "Acromatopsia",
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
const key = "entregaprova:accessibility";
let preferences = defaults;

function choice<T extends Record<string, string>>(value: unknown, options: T, fallback: keyof T): keyof T {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(options, value) ? value as keyof T : fallback;
}

export function applyPreferences(next: DisplayPreferences) {
  preferences = next;
  const root = document.documentElement;
  root.dataset.appearance = next.appearance;
  root.dataset.vision = next.vision;
  root.dataset.visionStrength = next.strength;
  root.dataset.fontSize = next.size;
}

export function restorePreferences() {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? "{}") as Partial<DisplayPreferences> | null;
    if (!value) return;
    applyPreferences({
      appearance: choice(value.appearance, appearances, defaults.appearance),
      vision: choice(value.vision, visionModes, defaults.vision),
      strength: choice(value.strength, strengths, defaults.strength),
      size: choice(value.size, sizes, defaults.size),
      sound: value.sound === true, vibration: value.vibration === true,
    });
  } catch { applyPreferences(defaults); }
}

export function readPreferences() { return preferences; }

export function savePreferences(next: DisplayPreferences) {
  applyPreferences(next);
  try { localStorage.setItem(key, JSON.stringify(next)); }
  catch { /* A preferência fica ativa nesta aba. */ }
}

const sounds = {
  camera: { notes: [440], vibration: [35] },
  captured: { notes: [520, 660], vibration: [45, 40, 45] },
  sent: { notes: [520, 660, 780], vibration: [65, 50, 65] },
  error: { notes: [370, 250], vibration: [130, 60, 55] },
} as const;
let context: AudioContext | undefined;

export function unlockFeedbackAudio() {
  if (!preferences.sound || typeof AudioContext !== "function") return;
  try {
    context ??= new AudioContext();
    if (context.state === "suspended") void context.resume().catch(() => undefined);
  } catch { /* O retorno visual e o anúncio acessível continuam ativos. */ }
}

export function signalFeedback(event: keyof typeof sounds) {
  const pattern = sounds[event];
  if (preferences.vibration && typeof navigator.vibrate === "function") navigator.vibrate([...pattern.vibration]);
  if (!preferences.sound || context?.state !== "running") return;
  const audio = context;
  const now = audio.currentTime;
  pattern.notes.forEach((frequency, index) => {
    const tone = audio.createOscillator();
    const gain = audio.createGain();
    const start = now + index * 0.105;
    tone.frequency.value = frequency;
    tone.connect(gain).connect(audio.destination);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.045, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.09);
    tone.start(start);
    tone.stop(start + 0.1);
  });
}
