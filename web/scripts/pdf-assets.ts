import { readFile, readdir } from "node:fs/promises";
import { normalizePath, type Plugin } from "vite";

import pkg from "pdfjs-dist/package.json" with { type: "json" };
export const pdfRoot = "pdfjs/" + pkg.version + "/";
const root = new URL("../node_modules/pdfjs-dist/", import.meta.url);
const decoders = [
  "jbig2.wasm",
  "jbig2_nowasm_fallback.js",
  "openjpeg.wasm",
  "openjpeg_nowasm_fallback.js",
  "qcms_bg.wasm",
  "LICENSE_JBIG2",
  "LICENSE_OPENJPEG",
  "LICENSE_QCMS",
  "LICENSE_PDFJS_JBIG2",
  "LICENSE_PDFJS_OPENJPEG",
  "LICENSE_PDFJS_QCMS",
];

// Classify before Vite folds worker chunks into the parent bundle as assets.
export function chunkFileNames({ moduleIds }: { moduleIds: string[] }) {
  const sources = moduleIds.filter(id => !/^\0?(vite|rolldown):/.test(id));
  // Vite turns ?worker&url into a URL stub in the importing app chunk.
  const pdf = sources.filter(id => normalizePath(id).includes("/node_modules/pdfjs-dist/") && !id.includes("?worker"));
  if (pdf.length && pdf.length !== sources.length)
    throw new Error("Mixed PDF.js chunk: " + sources.join(", "));
  return pdf.length
    ? "assets/pdfjs/[name]-[hash].js"
    : "assets/[name]-[hash].js";
}

export async function files() {
  const paths = ["LICENSE", ...decoders.map((name) => "wasm/" + name)];
  for (const dir of ["cmaps", "standard_fonts", "iccs"]) {
    for (const name of await readdir(new URL(dir + "/", root))) {
      if (/^LICENSE|\.(bcmap|pfb|ttf|icc)$/.test(name))
        paths.push(dir + "/" + name);
    }
  }
  return new Map(paths.map((path) => [pdfRoot + path, new URL(path, root)]));
}

export function pdfAssets(): Plugin {
  return {
    name: "notes-pdf-assets",
    async buildStart() {
      if (this.environment.mode !== "build") return;
      for (const [fileName, url] of await files()) {
        this.emitFile({ type: "asset", fileName, source: await readFile(url) });
      }
    },
    async configureServer(server) {
      const allowed = await files();
      const prefix = server.config.base;
      server.middlewares.use(async (req, res, next) => {
        const path = req.url?.split("?")[0];
        if (!path?.startsWith(prefix + "pdfjs/")) return next();
        const url = allowed.get(path.slice(prefix.length));
        if (!url || (req.method !== "GET" && req.method !== "HEAD")) {
          res.writeHead(404).end();
          return;
        }
        try {
          const data = await readFile(url);
          res.setHeader(
            "Content-Type",
            path.endsWith(".wasm")
              ? "application/wasm"
              : path.endsWith(".js")
                ? "text/javascript"
                : "application/octet-stream",
          );
          res.end(data);
        } catch (error) {
          next(error);
        }
      });
    },
  };
}
