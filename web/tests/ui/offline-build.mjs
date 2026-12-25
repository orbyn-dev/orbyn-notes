import { strict as assert } from "node:assert";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { build } from "vite";

const scratch = await mkdtemp(join(tmpdir(), "notes-offline-"));
try {
  async function builtWorker(name, alterNotice) {
    const outDir = join(scratch, name);
    await build({
      logLevel: "silent",
      build: { outDir, emptyOutDir: true },
      plugins: [
        {
          name: "test-notice-change",
          enforce: "pre",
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
  runInNewContext(currentWorker, {
    self: {
      addEventListener: (name, handler) => {
        handlers[name] = handler;
      },
    },
    caches: {
      keys: async () => [oldCache, currentCache, unrelated],
      delete: async (key) => {
        deleted.push(key);
      },
    },
  });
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
    "Production workers invalidate on notice changes and retire only the previous scope cache.",
  );
} finally {
  await rm(scratch, { recursive: true, force: true });
}
