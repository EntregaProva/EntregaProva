import type { DisplayPreferences } from "./accessibility.ts";

export const vibrationPatterns = {
  camera: [35],
  captured: [45, 40, 45],
  sent: [65, 50, 65],
  error: [130, 60, 55],
} as const;

export type ProofFeedback = keyof typeof vibrationPatterns;
type DeliverSignal = (event: ProofFeedback) => void | Promise<void>;

export function signalFeedback(
  event: ProofFeedback,
  { sound, vibration }: Pick<DisplayPreferences, "sound" | "vibration">,
  play: DeliverSignal,
  vibrate: DeliverSignal,
) {
  if (sound) attemptSignal(() => play(event));
  if (vibration) attemptSignal(() => vibrate(event));
}

export function attemptSignal(send: () => void | Promise<void>) {
  try {
    void Promise.resolve(send()).catch(() => undefined);
  } catch {
    // O retorno visual e a operação continuam disponíveis.
  }
}
