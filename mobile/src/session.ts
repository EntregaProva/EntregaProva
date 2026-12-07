import { initializeApp, type FirebaseOptions } from "@firebase/app";
import { connectAuthEmulator, initializeAuth, type Auth } from "@firebase/auth";
import { persistence } from "./auth-persistence";
import { withTimeout } from "./timeout";

const defaultProject = "entregaprova";
const projectId = process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID || defaultProject;
const apiKey = process.env.EXPO_PUBLIC_FIREBASE_API_KEY;
const emulatorUrl = process.env.EXPO_PUBLIC_AUTH_EMULATOR_URL;
const localQa = process.env.EXPO_PUBLIC_VARIANT === "qa-local" &&
  projectId === "demo-entregaprova" && emulatorUrl === "http://127.0.0.1:9099";
const useEmulator = Boolean(emulatorUrl) && (__DEV__ || localQa);
let authPromise: Promise<Auth> | undefined;

async function loadOptions(): Promise<FirebaseOptions> {
  if (apiKey || useEmulator) return { apiKey: apiKey || "emulator-key", projectId };
  if (projectId !== defaultProject) throw new Error("Configure a chave pública do Firebase no ambiente do app.");

  return withTimeout(async signal => {
    const response = await fetch("https://entregaprova.web.app/__/firebase/init.json", { signal });
    if (!response.ok) throw new Error("Não foi possível carregar a configuração do EntregaProva.");
    const config = await response.json() as FirebaseOptions;
    if (config.projectId !== defaultProject || !config.apiKey) throw new Error("Configuração inválida do EntregaProva.");
    return config;
  }, 10_000);
}

export function getMobileAuth() {
  authPromise ??= loadOptions().then(options => {
    const auth = initializeAuth(initializeApp(options), { persistence });
    auth.languageCode = "pt-BR";
    if (useEmulator && emulatorUrl) connectAuthEmulator(auth, emulatorUrl, { disableWarnings: true });
    return auth;
  }).catch((error: unknown) => {
    authPromise = undefined;
    throw error;
  });
  return authPromise;
}
