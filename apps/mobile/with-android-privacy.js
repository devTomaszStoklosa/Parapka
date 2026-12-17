const {
  withAndroidManifest,
  withDangerousMod,
} = require("expo/config-plugins");
const fs = require("node:fs/promises");
const path = require("node:path");

module.exports = function withAndroidPrivacy(config) {
  withAndroidManifest(config, (mod) => {
    const attrs = mod.modResults.manifest.application[0].$;
    attrs["android:allowBackup"] = "false";
    attrs["android:fullBackupContent"] = "false";
    attrs["android:dataExtractionRules"] = "@xml/parapka_backup";
    attrs["android:networkSecurityConfig"] = "@xml/parapka_network";
    return mod;
  });
  return withDangerousMod(config, [
    "android",
    async (mod) => {
      const dir = path.join(
        mod.modRequest.platformProjectRoot,
        "app/src/main/res/xml",
      );
      await fs.mkdir(dir, { recursive: true });
      const exclude = [
        "root",
        "file",
        "database",
        "sharedpref",
        "external",
        "device_root",
        "device_file",
        "device_database",
        "device_sharedpref",
      ]
        .map((domain) => `<exclude domain="${domain}" path="." />`)
        .join("\n");
      await fs.writeFile(
        path.join(dir, "parapka_backup.xml"),
        `<data-extraction-rules>
      <cloud-backup>${exclude}</cloud-backup>
      <device-transfer>${exclude}</device-transfer>
    </data-extraction-rules>`,
      );
      await fs.writeFile(
        path.join(dir, "parapka_network.xml"),
        `<network-security-config>
      <base-config cleartextTrafficPermitted="false" />
      <domain-config cleartextTrafficPermitted="true"><domain includeSubdomains="false">localhost</domain><domain includeSubdomains="false">127.0.0.1</domain></domain-config>
    </network-security-config>`,
      );
      return mod;
    },
  ]);
};
