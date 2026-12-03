import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import type { Plugin } from "vite";

const webRoot = new URL("../", import.meta.url);
const noticeFiles = [
  ["src/generated/wasm/LICENSE-MIT", "engine/LICENSE-MIT"],
  ["src/generated/wasm/LICENSE-APACHE", "engine/LICENSE-APACHE"],
  ["engine-pin.json", "engine/engine-pin.json"],
] as const;

export function engineNotices(): Plugin {
  return {
    name: "notes-engine-notices",
    apply: "build",
    async buildStart() {
      for (const [source, fileName] of noticeFiles) {
        this.addWatchFile(fileURLToPath(new URL(source, webRoot)));
        this.emitFile({
          type: "asset",
          fileName,
          source: await readFile(new URL(source, webRoot)),
        });
      }
    },
  };
}
