import { readFile } from "node:fs/promises";
import { strict as assert } from "node:assert";

const root = new URL("../", import.meta.url);
for (const [source, emitted] of [
  ["src/generated/wasm/LICENSE-MIT", "dist/engine/LICENSE-MIT"],
  ["src/generated/wasm/LICENSE-APACHE", "dist/engine/LICENSE-APACHE"],
  ["engine-pin.json", "dist/engine/engine-pin.json"],
]) {
  assert.deepEqual(
    await readFile(new URL(emitted, root)),
    await readFile(new URL(source, root)),
    `${emitted} differs from ${source}`,
  );
}
const notices = await readFile(new URL("dist/third-party-notices.txt", root), "utf8");
assert.match(notices, /engine\/LICENSE-MIT/);
assert.match(notices, /engine\/LICENSE-APACHE/);
assert.match(notices, /engine\/engine-pin\.json/);
console.log("Verified emitted engine notices and provenance against their sources.");
