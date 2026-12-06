const { AndroidConfig, withAndroidManifest, withDangerousMod } = require("expo/config-plugins");
const { mkdirSync, writeFileSync } = require("node:fs");
const { join } = require("node:path");

module.exports = function withReleaseTransport(config) {
  if (!process.env.ENTREGAPROVA_CHANNEL) return config;
  const local = process.env.ENTREGAPROVA_CHANNEL === "qa-local";
  config = withAndroidManifest(config, mod => {
    const application = AndroidConfig.Manifest.getMainApplicationOrThrow(mod.modResults);
    application.$["android:allowBackup"] = "false";
    application.$["android:usesCleartextTraffic"] = "false";
    if (local) application.$["android:networkSecurityConfig"] = "@xml/qa_local_network";
    else if (application.$["android:networkSecurityConfig"] === "@xml/qa_local_network") {
      delete application.$["android:networkSecurityConfig"];
    }
    return mod;
  });
  if (!local) return config;
  return withDangerousMod(config, ["android", mod => {
    const xmlDirectory = join(mod.modRequest.platformProjectRoot, "app", "src", "main", "res", "xml");
    mkdirSync(xmlDirectory, { recursive: true });
    writeFileSync(join(xmlDirectory, "qa_local_network.xml"), `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
  <base-config cleartextTrafficPermitted="false"/>
  <domain-config cleartextTrafficPermitted="true">
    <domain includeSubdomains="false">127.0.0.1</domain>
  </domain-config>
</network-security-config>
`);
    return mod;
  }]);
};
