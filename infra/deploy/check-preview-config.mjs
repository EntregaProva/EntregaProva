import { checkWebConfig } from "./check-web-config.mjs";

checkWebConfig();
const { VITE_API_URL, VITE_FIREBASE_PROJECT_ID, LIVE_API_URL, LIVE_FIREBASE_PROJECT_ID } = process.env;
if (!LIVE_API_URL || !LIVE_FIREBASE_PROJECT_ID) {
  throw new Error("Configure a identidade do ambiente publicado para validar o isolamento do preview");
}
if (new URL(VITE_API_URL).origin === new URL(LIVE_API_URL).origin ||
    VITE_FIREBASE_PROJECT_ID.trim() === LIVE_FIREBASE_PROJECT_ID.trim()) {
  throw new Error("O preview deve usar uma API e um projeto Firebase exclusivos de homologação");
}
