import { spawnSync } from "node:child_process";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { cargoPath, desktopBuild } from "./desktop-options.mjs";

const { cargo, flags } = desktopBuild(process.platform, process.argv.slice(2));
const web = fileURLToPath(new URL("../", import.meta.url));
const cli = resolve(web, "node_modules/@tauri-apps/cli/tauri.js");
const result = spawnSync(process.execPath, [cli, "build", ...flags], {
  cwd: web,
  stdio: "inherit",
  env: {
    ...process.env,
    PATH: cargoPath(cargo, homedir(), process.env),
    CARGO_TARGET_DIR: join(homedir(), ".cache", "orbyn-notes-native", "target"),
    VITE_ENGINE_URL: "",
  },
});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
