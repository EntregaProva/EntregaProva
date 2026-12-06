import { defineConfig } from "@playwright/test";

const app = "http://127.0.0.1:5178";
const api = "http://127.0.0.1:3318";
const pwa = "http://127.0.0.1:5179";
const emulators = {
  FIREBASE_AUTH_EMULATOR_HOST: process.env.FIREBASE_AUTH_EMULATOR_HOST ?? "127.0.0.1:9099",
  FIRESTORE_EMULATOR_HOST: process.env.FIRESTORE_EMULATOR_HOST ?? "127.0.0.1:8080",
  FIREBASE_STORAGE_EMULATOR_HOST: process.env.FIREBASE_STORAGE_EMULATOR_HOST ?? "127.0.0.1:9199",
};
for (const host of Object.values(emulators)) {
  if (!/^(?:127\.0\.0\.1|localhost):\d+$/.test(host)) throw new Error("Use emuladores no próprio computador.");
}
const authEmulatorUrl = `http://${emulators.FIREBASE_AUTH_EMULATOR_HOST}`;
const project = "demo-entregaprova";
const webEnvironment = {
  VITE_API_URL: api,
  VITE_FIREBASE_PROJECT_ID: project,
  VITE_FIREBASE_API_KEY: "emulator-key",
  VITE_USE_EMULATORS: "true",
  VITE_AUTH_EMULATOR_URL: authEmulatorUrl,
};

export default defineConfig({
  testDir: "./e2e",
  workers: 1,
  use: { trace: "retain-on-failure" },
  projects: [
    { name: "portal", testIgnore: "**/pwa-privacidade.spec.ts", use: { baseURL: app } },
    { name: "pwa", testMatch: "**/pwa-privacidade.spec.ts", use: { baseURL: pwa } },
  ],
  webServer: [
    {
      command: "npm --prefix ../backend run dev",
      url: `${api}/readyz`,
      env: {
        ...emulators,
        FIREBASE_PROJECT_ID: project,
        NODE_ENV: "development",
        PROOF_STORAGE_PROVIDER: "firebase-emulator",
        PORT: "3318",
        CORS_ALLOWED_ORIGINS: `${app},${pwa}`,
      },
    },
    {
      command: "npm run dev -- --host 127.0.0.1 --port 5178 --strictPort",
      url: app,
      env: webEnvironment,
    },
    {
      command: "npm run build && npm run preview -- --host 127.0.0.1 --port 5179 --strictPort",
      url: pwa,
      env: webEnvironment,
    },
  ],
});
