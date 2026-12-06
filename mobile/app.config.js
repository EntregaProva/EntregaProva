module.exports = ({ config }) => {
  const channel = process.env.ENTREGAPROVA_CHANNEL;
  if (channel === "qa-local") {
    if (process.env.EXPO_PUBLIC_VARIANT !== "qa-local" ||
        process.env.EXPO_PUBLIC_API_URL !== "http://127.0.0.1:3000" ||
        process.env.EXPO_PUBLIC_AUTH_EMULATOR_URL !== "http://127.0.0.1:9099" ||
        process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID !== "demo-entregaprova") {
      throw new Error("O APK de homologação local exige apenas API e emulador no dispositivo via adb reverse.");
    }
    return {
      ...config,
      name: "EntregaProva Homologação",
      scheme: "entregaprova-homolog",
      android: { ...config.android, package: "com.entregaprova.mobile.homolog" },
    };
  }
  if (channel !== "pilot") return config;

  const api = new URL(process.env.EXPO_PUBLIC_API_URL || "http://localhost");
  const project = process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID;
  if (api.protocol !== "https:" || api.username || api.password || api.pathname !== "/" || api.search || api.hash ||
      api.hostname === "entregaprova.onrender.com" || !project || project === "entregaprova" ||
      !process.env.EXPO_PUBLIC_FIREBASE_API_KEY) {
    throw new Error("Defina uma origem HTTPS e um Firebase de homologação exclusivos para o piloto.");
  }
  return {
    ...config,
    name: "EntregaProva Piloto",
    scheme: "entregaprova-piloto",
    android: { ...config.android, package: "com.entregaprova.mobile.pilot" },
    ios: { ...config.ios, bundleIdentifier: "com.entregaprova.mobile.pilot" },
  };
};
