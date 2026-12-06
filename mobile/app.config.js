module.exports = ({ config }) => {
  const pilot = process.env.ENTREGAPROVA_CHANNEL === "pilot";
  if (!pilot) return config;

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
