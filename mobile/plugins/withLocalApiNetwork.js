const { withAndroidManifest, withInfoPlist } = require("@expo/config-plugins");

const isProductionBuild = process.env.EAS_BUILD_PROFILE === "production";

function withLocalApiNetwork(config) {
  config = withAndroidManifest(config, (mod) => {
    const application = mod.modResults.manifest.application?.[0];
    if (!application) {
      throw new Error("Android manifest has no application element.");
    }
    if (isProductionBuild) {
      delete application.$["android:usesCleartextTraffic"];
    } else {
      application.$["android:usesCleartextTraffic"] = "true";
    }
    return mod;
  });

  config = withInfoPlist(config, (mod) => {
    if (isProductionBuild) {
      delete mod.modResults.NSLocalNetworkUsageDescription;
      delete mod.modResults.NSAppTransportSecurity?.NSAllowsLocalNetworking;
    } else {
      mod.modResults.NSLocalNetworkUsageDescription =
        "Kết nối tới backend Smart Plant Care trong mạng nội bộ khi phát triển.";
      mod.modResults.NSAppTransportSecurity = {
        ...mod.modResults.NSAppTransportSecurity,
        NSAllowsLocalNetworking: true,
      };
    }
    return mod;
  });

  return config;
}

module.exports = withLocalApiNetwork;
