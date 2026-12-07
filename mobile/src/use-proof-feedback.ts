import { useCallback } from "react";
import { Platform, Vibration } from "react-native";
import * as Haptics from "expo-haptics";
import type { AudioPlayer } from "expo-audio";
import { useAccessibility } from "./accessibility-context";
import { attemptSignal, signalFeedback, vibrationPatterns, type ProofFeedback } from "./proof-feedback";

const cues: Record<ProofFeedback, number> = {
  camera: require("../assets/feedback/camera.wav"),
  captured: require("../assets/feedback/captured.wav"),
  sent: require("../assets/feedback/sent.wav"),
  error: require("../assets/feedback/error.wav"),
};
const players: Partial<Record<ProofFeedback, AudioPlayer>> = {};
let currentPlayer: AudioPlayer | undefined;
let playRequest = 0;

function playSound(event: ProofFeedback) {
  // Carrega na primeira reprodução, inclusive em builds de desenvolvimento sem o módulo nativo.
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- O disparo precisa permanecer no gesto no navegador.
  const { createAudioPlayer } = require("expo-audio") as typeof import("expo-audio");
  const player = players[event] ??= createAudioPlayer(cues[event]);
  const request = ++playRequest;
  if (currentPlayer?.playing) currentPlayer.pause();
  currentPlayer = player;

  if (player.currentTime === 0) {
    player.play();
    return;
  }
  return player.seekTo(0).then(() => {
    if (request === playRequest) player.play();
  });
}

function vibrate(event: ProofFeedback) {
  const pattern = vibrationPatterns[event];
  if (Platform.OS === "android") {
    Vibration.vibrate([0, ...pattern]);
  } else if (Platform.OS === "web") {
    if (typeof navigator !== "undefined") navigator.vibrate?.([...pattern]);
  } else if (event === "camera") {
    return Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  } else if (event === "captured") {
    return Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
  } else {
    return Haptics.notificationAsync(event === "sent" ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error);
  }
}

export function useProofFeedback() {
  const { readPreferences } = useAccessibility();
  return useCallback((event: ProofFeedback | "scan") => {
    const preferences = readPreferences();
    if (event === "scan") {
      if (preferences.vibration) attemptSignal(() => Haptics.selectionAsync());
      return;
    }
    signalFeedback(event, preferences, playSound, vibrate);
  }, [readPreferences]);
}
