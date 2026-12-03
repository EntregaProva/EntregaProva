const { withAppBuildGradle } = require("expo/config-plugins");

const marker = "    defaultConfig {";
const objectPathLimit = "-DCMAKE_OBJECT_PATH_MAX=230";

module.exports = function withShortAndroidObjectPaths(config) {
  return withAppBuildGradle(config, mod => {
    const gradle = mod.modResults;
    if (gradle.contents.includes(objectPathLimit)) return mod;
    if (gradle.language !== "groovy" || !gradle.contents.includes(marker)) {
      throw new Error("Não foi possível configurar os caminhos do CMake no template Android.");
    }

    gradle.contents = gradle.contents.replace(marker, `${marker}
        if (System.getProperty("os.name").startsWith("Windows")) {
            externalNativeBuild {
                cmake {
                    arguments "${objectPathLimit}"
                }
            }
        }`);
    return mod;
  });
};
