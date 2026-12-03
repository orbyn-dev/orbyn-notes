import { readFile, readdir } from "node:fs/promises";
import { strict as assert } from "node:assert";
import { createHash } from "node:crypto";

const root = new URL("../", import.meta.url);
const engineFiles = [
  ["src/generated/wasm/LICENSE-MIT", "engine/LICENSE-MIT"],
  ["src/generated/wasm/LICENSE-APACHE", "engine/LICENSE-APACHE"],
  ["engine-pin.json", "engine/engine-pin.json"],
];
for (const [source, emitted] of engineFiles) {
  assert.deepEqual(
    await readFile(new URL(`dist/${emitted}`, root)),
    await readFile(new URL(source, root)),
    `${emitted} differs from ${source}`,
  );
}
const notices = await readFile(
  new URL("dist/third-party-notices.txt", root),
  "utf8",
);
for (const [, emitted] of engineFiles) assert.ok(notices.includes(emitted));

const assets = await readdir(new URL("dist/assets/", root));
const wasm = assets.filter((name) => /^orbyn_wasm_bg-.*\.wasm$/.test(name));
assert.equal(wasm.length, 1, "Expected one emitted engine WASM");
assert.deepEqual(
  await readFile(new URL(`dist/assets/${wasm[0]}`, root)),
  await readFile(new URL("src/generated/wasm/orbyn_wasm_bg.wasm", root)),
);

const worker = await readFile(new URL("dist/sw.js", root), "utf8");
const cache = worker.match(
  /const CACHE="orbyn-notes-shell-[a-f0-9]{8}-[a-f0-9]{16}-([a-f0-9]{16})"/,
);
const assetList = worker.match(/const ASSETS=(\[[^;]+\]);/);
assert.ok(cache && assetList, "Expected offline shell cache and assets");
const names = JSON.parse(assetList[1]).map((path) => {
  assert.ok(path.startsWith("/"));
  return path.slice(1);
});
for (const [, emitted] of engineFiles) assert.ok(names.includes(emitted));
assert.ok(names.includes(`assets/${wasm[0]}`));
const hash = createHash("sha256");
for (const name of names.filter((name) => name.startsWith("engine/")).sort()) {
  hash.update(name);
  hash.update(await readFile(new URL(`dist/${name}`, root)));
}
assert.equal(
  cache[1],
  hash.digest("hex").slice(0, 16),
  "Offline cache version must include emitted notices",
);
const tauri = JSON.parse(
  await readFile(new URL("src-tauri/tauri.conf.json", root), "utf8"),
);
assert.equal(tauri.build.frontendDist, "../dist");
console.log(
  "Verified emitted engine notices, provenance, WASM and offline cache; Tauri frontendDist is dist.",
);
