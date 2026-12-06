const { AndroidConfig, withAndroidManifest } = require("expo/config-plugins");

module.exports = function withReleaseTransport(config) {
  if (!process.env.ENTREGAPROVA_CHANNEL) return config;
  return withAndroidManifest(config, mod => {
    const application = AndroidConfig.Manifest.getMainApplicationOrThrow(mod.modResults);
    application.$["android:allowBackup"] = "false";
    application.$["android:usesCleartextTraffic"] = "false";
    return mod;
  });
};
