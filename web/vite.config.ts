import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { createHash } from "node:crypto";
import type { Plugin } from "vite";
import { engineNotices } from "./scripts/engine-notices.ts";
import { chunkFileNames, pdfAssets } from "./scripts/pdf-assets.ts";
import { serviceWorkerSource } from "./src/ui/offline.ts";
const output = { chunkFileNames, entryFileNames: chunkFileNames };

function offlineShell(): Plugin {
  let base = "/";
  return {
    name: "notes-offline-shell",
    enforce: "post",
    configResolved(config) {
      base = config.base;
    },
    generateBundle(_options, bundle) {
      if (!base.startsWith("/") || !base.endsWith("/"))
        throw new Error(
          "Offline shell requires an absolute path base ending in /.",
        );
      const names = Object.keys(bundle)
        .filter((name) => !name.endsWith(".map"))
        .sort();
      if (!names.includes("index.html"))
        throw new Error("Offline shell requires the built index.html.");
      // A static PDF import would leave the installed shell incomplete.
      const eager = new Set(
        names.filter((name) => {
          const file = bundle[name]!;
          return file.type === "chunk" && file.isEntry;
        }),
      );
      for (const name of eager) {
        const file = bundle[name];
        if (file?.type !== "chunk") continue;
        if (name.startsWith("assets/pdfjs/"))
          throw new Error("PDF code must be dynamically imported.");
        for (const dependency of file.imports) eager.add(dependency);
      }
      const install: string[] = [];
      const lazy: string[] = [];
      const hash = createHash("sha256");
      for (const name of names) {
        const file = bundle[name]!;
        const pdf =
          name.startsWith("pdfjs/") || name.startsWith("assets/pdfjs/");
        (pdf ? lazy : install).push(base + name);
        hash.update(name);
        hash.update(file.type === "chunk" ? file.code : file.source);
      }
      const scope = createHash("sha256").update(base).digest("hex").slice(0, 8);
      const version = hash.digest("hex").slice(0, 16);
      this.emitFile({
        type: "asset",
        fileName: "sw.js",
        source: serviceWorkerSource(
          `orbyn-notes-shell-${scope}-${version}`,
          install,
          base,
          lazy,
        ),
      });
    },
  };
}
export default defineConfig({
  plugins: [react(), engineNotices(), pdfAssets(), offlineShell()],
  build: { rolldownOptions: { output } },
  worker: {
    format: "es",
    rolldownOptions: { output },
  },
  test: {
    include: ["tests/**/*.test.{ts,tsx}"],
    environment: "jsdom",
    setupFiles: ["./tests/ui/setup.ts"],
  },
});
