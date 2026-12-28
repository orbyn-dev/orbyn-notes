import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { createHash } from "node:crypto";
import type { Plugin } from "vite";
import { engineNotices } from "./scripts/engine-notices.ts";
import { chunkFileNames, files, pdfAssets, pdfRoot } from "./scripts/pdf-assets.ts";
import { serviceWorkerSource } from "./src/ui/offline.ts";
const workers = new Set<string>();
const output = { chunkFileNames, entryFileNames: chunkFileNames };

function offlineShell(): Plugin {
  let base = "/";
  return {
    name: "notes-offline-shell",
    enforce: "post",
    configResolved(config) {
      base = config.base;
    },
    async generateBundle(_options, bundle) {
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
      const data = await files();
      const install: string[] = [];
      const lazy: string[] = [];
      const hash = createHash("sha256");
      for (const name of names) {
        const file = bundle[name]!;
        const pdf = name.startsWith("pdfjs/") || name.startsWith("assets/pdfjs/");
        if (file.type === "chunk") {
          if (pdf !== chunkFileNames(file).startsWith("assets/pdfjs/") ||
              (pdf && file.imports.some(id => !id.startsWith("assets/pdfjs/"))))
            throw new Error("Invalid PDF chunk: " + name);
          if (!pdf && file.imports.some(id => id.startsWith("assets/pdfjs/")))
            throw new Error("PDF code must be dynamically imported.");
        } else if (pdf && !data.has(name) && !workers.has(name))
          throw new Error("Unexpected lazy asset: " + name);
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
  define: { __PDF_ROOT__: JSON.stringify(pdfRoot) },
  plugins: [react(), engineNotices(), pdfAssets(), offlineShell()],
  build: { rolldownOptions: { output } },
  worker: {
    format: "es",
    plugins: () => [{
      name: "pdf-worker-files",
      generateBundle(_, bundle) {
        for (const file of Object.values(bundle))
          if (file.type === "chunk" && chunkFileNames(file).startsWith("assets/pdfjs/"))
            workers.add(file.fileName);
      },
    }],
    rolldownOptions: { output },
  },
  test: {
    include: ["tests/**/*.test.{ts,tsx}"],
    environment: "jsdom",
    setupFiles: ["./tests/locks.ts", "./tests/ui/setup.ts"],
  },
});
