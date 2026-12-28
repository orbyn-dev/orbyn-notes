import { readFile, readdir } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { strict as assert } from "node:assert";

const root = new URL("../", import.meta.url);
const dist = process.argv[2]
  ? pathToFileURL(process.argv[2] + "/")
  : new URL("dist/", root);
const engineFiles = [
  ["src/generated/wasm/LICENSE-MIT", "engine/LICENSE-MIT"],
  ["src/generated/wasm/LICENSE-APACHE", "engine/LICENSE-APACHE"],
  ["engine-pin.json", "engine/engine-pin.json"],
];
for (const [source, emitted] of engineFiles) {
  assert.deepEqual(
    await readFile(new URL(emitted, dist)),
    await readFile(new URL(source, root)),
    `${emitted} differs from ${source}`,
  );
}
const notices = await readFile(
  new URL("third-party-notices.txt", dist),
  "utf8",
);
for (const [, emitted] of engineFiles) assert.ok(notices.includes(emitted));

const assets = await readdir(new URL("assets/", dist));
const wasm = assets.filter((name) => /^orbyn_wasm_bg-.*\.wasm$/.test(name));
assert.equal(wasm.length, 1, "Expected one emitted engine WASM");
assert.deepEqual(
  await readFile(new URL(`assets/${wasm[0]}`, dist)),
  await readFile(new URL("src/generated/wasm/orbyn_wasm_bg.wasm", root)),
);

const worker = await readFile(new URL("sw.js", dist), "utf8");
const cache = worker.match(
  /const CACHE="orbyn-notes-shell-[a-f0-9]{8}-([a-f0-9]{16})"/,
);
const assetList = worker.match(/const ASSETS=(\[[^;]+\]);/);
assert.ok(cache && assetList, "Expected offline shell cache and assets");
const base = JSON.parse(worker.match(/const ROOT=("[^"]+");/)[1]);
const relative = (path) => {
  assert.ok(path.startsWith(base));
  return path.slice(base.length);
};
const names = JSON.parse(assetList[1]).map(relative);
const lazy = JSON.parse(worker.match(/const LAZY=(\[[^;]+\]);/)[1]).map(
  relative,
);
assert.ok(
  !names.some((name) => /^(assets\/)?pdfjs\//.test(name)),
  "PDF in install list",
);

const source = new URL("node_modules/pdfjs-dist/", root);
const pkg = JSON.parse(await readFile(new URL("package.json", source), "utf8"));
assert.ok(notices.includes(`pdfjs-dist ${pkg.version}\nLicense: Apache-2.0`));
const pdfRoot = "pdfjs/" + pkg.version + "/";
const expected = ["LICENSE"];
for (const dir of ["cmaps", "standard_fonts", "iccs", "wasm"]) {
  for (const name of await readdir(new URL(dir + "/", source))) {
    if (!/quickjs/i.test(name)) expected.push(dir + "/" + name);
  }
}
const references = new Set(notices.split(/\s+/));
for (const path of expected) {
  const emitted = pdfRoot + path;
  if (path.includes("LICENSE")) assert.ok(references.has(emitted), emitted);
  assert.deepEqual(
    await readFile(new URL(emitted, dist)),
    await readFile(new URL(path, source)),
    emitted,
  );
}
const chunks = assets.includes("pdfjs")
  ? (await readdir(new URL("assets/pdfjs/", dist))).filter(
      (name) => !name.endsWith(".map"),
    )
  : [];
assert.deepEqual(
  lazy.sort(),
  [
    ...expected.map((path) => pdfRoot + path),
    ...chunks.map((name) => "assets/pdfjs/" + name),
  ].sort(),
  "Expected only PDF resources and chunks on demand",
);
for (const [, emitted] of engineFiles) assert.ok(names.includes(emitted));
assert.ok(names.includes(`assets/${wasm[0]}`));
const tauri = JSON.parse(
  await readFile(new URL("src-tauri/tauri.conf.json", root), "utf8"),
);
assert.equal(tauri.build.frontendDist, "../dist");
console.log(
  "Verified engine provenance, WASM, PDF assets, notices and offline lists; Tauri frontendDist is dist.",
);
