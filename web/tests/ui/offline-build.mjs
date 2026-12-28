import { strict as assert } from "node:assert";
import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { runInNewContext } from "node:vm";
import { build, normalizePath } from "vite";

const scratch = await mkdtemp(join(import.meta.dirname, "notes-offline-"));
try {
  const dir = join(scratch, "src/pdf");
  await mkdir(dir, { recursive: true });
  await writeFile(
    join(dir, "reader.js"),
    'export { openPdf } from "/src/pdf/engine.ts";',
  );
  async function builtWorker(name, alterNotice) {
    const outDir = join(scratch, name);
    await build({
      base: "/notes/",
      logLevel: "silent",
      build: { outDir, emptyOutDir: true },
      plugins: [
        {
          name: "test-notice-change",
          enforce: "pre",
          transformIndexHtml: {
            order: "pre",
            handler(html) {
              if (name === "static")
                return html.replace("</body>", '<script type="module">import * as pdf from "pdfjs-dist/legacy/build/pdf.mjs"; window.pdf = pdf;</script></body>');
              return html.replace(
                "</body>",
                `<script type="module">import { PdfOpenError } from "/src/pdf/contracts.ts"; window.ErrorType = PdfOpenError; window.openReader = () => import("/${normalizePath(relative(process.cwd(), dir))}/reader.js")</script></body>`,
              );
            },
          },
          generateBundle(_options, bundle) {
            if (alterNotice) {
              const notice = bundle["engine/LICENSE-MIT"];
              assert.ok(notice && notice.type === "asset");
              notice.source = Buffer.concat([
                Buffer.from(notice.source),
                Buffer.from("\nfixture change\n"),
              ]);
            }
          },
        },
      ],
    });
    return readFile(join(outDir, "sw.js"), "utf8");
  }
  await assert.rejects(builtWorker("static"), /Mixed PDF.js chunk|PDF code must be dynamically imported/);
  const oldWorker = await builtWorker("old", false);
  const currentWorker = await builtWorker("current", true);
  const cacheName = (source) =>
    JSON.parse(source.match(/const CACHE=("[^"]+")/)[1]);
  const oldCache = cacheName(oldWorker);
  const currentCache = cacheName(currentWorker);
  assert.notEqual(
    currentCache,
    oldCache,
    "Changing the emitted notice must change the cache version",
  );
  const deleted = [];
  const handlers = {};
  const unrelated = "orbyn-notes-shell-other-scope-version";
  const origin = "https://notes.example";
  const saved = new Map();
  let installed;
  let mime = "text/html; charset=utf-8";
  let status = 503;
  let calls = 0;
  runInNewContext(currentWorker, {
    URL,
    fetch: async ({ url }) => {
      calls++;
      return { headers: { get: () => mime }, status, url, clone: () => "saved" };
    },
    self: {
      location: { origin },
      addEventListener: (name, handler) => {
        handlers[name] = handler;
      },
    },
    caches: {
      open: async () => ({
        addAll: (paths) => {
          installed = [...paths];
        },
        match: (path) => saved.get(path),
        put: (path, response) => Promise.resolve(saved.set(path, response)),
      }),
      keys: async () => [oldCache, currentCache, unrelated],
      delete: async (key) => {
        deleted.push(key);
      },
    },
  });
  let installation;
  handlers.install({
    waitUntil: (promise) => {
      installation = promise;
    },
  });
  await installation;
  assert.ok(installed.every((path) => !path.includes("/pdfjs/")));
  const lazy = JSON.parse(currentWorker.match(/const LAZY=(\[[^;]+\]);/)[1]);
  assert.ok(installed.some(path => path.startsWith("/notes/assets/reader-")));
  assert.ok(installed.some(path => path.endsWith(".css") && path.includes("/reader-")));
  for (const chunk of ["pdf", "pdf.worker"]) {
    assert.ok(
      lazy.some((path) =>
        path.startsWith("/notes/assets/pdfjs/" + chunk + "-"),
      ),
      chunk,
    );
  }
  const out = join(scratch, "old");
  const verify = () =>
    spawnSync(process.execPath, ["scripts/verify-engine-notices.mjs", out], {
      encoding: "utf8",
    });
  const valid = verify();
  assert.equal(valid.status, 0, valid.stderr);
  const entry = lazy.find((path) =>
    path.startsWith("/notes/assets/pdfjs/pdf-"),
  );
  await writeFile(
    join(out, "sw.js"),
    oldWorker.replace(
      "const ASSETS=[",
      `const ASSETS=[${JSON.stringify(entry)},`,
    ),
  );
  assert.match(verify().stderr, /PDF in install list/);
  await writeFile(join(out, "sw.js"), oldWorker);
  const noticePath = join(out, "third-party-notices.txt");
  const notices = await readFile(noticePath, "utf8");
  await writeFile(noticePath, notices.replace("cmaps/LICENSE", ""));
  assert.match(verify().stderr, /cmaps\/LICENSE/);

  const decoder = lazy.find(path => path.endsWith("/wasm/jbig2.wasm"));
  let write;
  function request(url) {
    let result;
    handlers.fetch({
      request: { url, method: "GET" },
      respondWith: (promise) => {
        result = promise;
      },
      waitUntil: (promise) => {
        write = promise;
      },
    });
    return result;
  }
  assert.equal(request(origin + decoder + "?private"), undefined);
  assert.equal(request("https://other.example" + decoder), undefined);
  assert.equal(request(origin + "/notes/pdfjs/private.pdf"), undefined);
  assert.equal((await request(origin + decoder)).status, 503);
  assert.equal(saved.size, 0);
  status = 200;
  await request(origin + decoder);
  assert.equal(saved.size, 0);
  mime = "application/wasm";
  assert.equal((await request(origin + decoder)).status, 200);
  await write;
  assert.equal(await request(origin + decoder), "saved");
  assert.equal(calls, 3);
  let activation;
  handlers.activate({
    waitUntil: (promise) => {
      activation = promise;
    },
  });
  await activation;
  assert.deepEqual(
    deleted,
    [oldCache],
    "Activation must retire the previous cache and retain current and unrelated scopes",
  );
  console.log(
    "Verified PDF lazy caching, notice checks and shell cache retirement.",
  );
} finally {
  await rm(scratch, { recursive: true, force: true });
}
