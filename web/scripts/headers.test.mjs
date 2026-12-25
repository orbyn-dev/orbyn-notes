import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { buildSecurityHeaders } from "./headers.mjs";

const BASIC_HTML = `<!doctype html>
<html lang="en">
  <head><title>Orbyn Notes</title></head>
  <body>
    <div id="root"></div>
    <script type="module" src="/assets/index-abc123.js"></script>
  </body>
</html>
`;

test("emits baseline security headers when VITE_ENGINE_URL is empty and no inline scripts exist", () => {
  const conf = buildSecurityHeaders(BASIC_HTML, "");
  assert.match(
    conf,
    /add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;/,
  );
  assert.match(conf, /add_header X-Frame-Options "DENY" always;/);
  assert.match(conf, /add_header X-Content-Type-Options "nosniff" always;/);
  assert.match(conf, /add_header Referrer-Policy "no-referrer" always;/);
  assert.match(
    conf,
    /add_header Cross-Origin-Opener-Policy "same-origin" always;/,
  );
  assert.match(
    conf,
    /add_header Permissions-Policy "camera=\(\), microphone=\(\), geolocation=\(\), interest-cohort=\(\)" always;/,
  );
  assert.match(
    conf,
    /Content-Security-Policy "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; frame-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'" always;/,
  );
});

test("adds https origin and wss equivalent to connect-src for https VITE_ENGINE_URL", () => {
  const conf = buildSecurityHeaders(BASIC_HTML, "https://api.orbyn.dev/");
  assert.match(
    conf,
    /connect-src 'self' https:\/\/api\.orbyn\.dev wss:\/\/api\.orbyn\.dev;/,
  );
});

test("allows loopback http origins in VITE_ENGINE_URL without wss", () => {
  for (const origin of [
    "http://127.0.0.1:8080",
    "http://localhost:8080",
    "http://[::1]:8080",
  ]) {
    const conf = buildSecurityHeaders(BASIC_HTML, origin);
    assert.ok(
      conf.includes(`connect-src 'self' ${origin};`),
      `expected ${origin} in connect-src`,
    );
    assert.ok(!conf.includes("wss:"), "loopback http must not emit wss:");
  }
});

test("rejects non-loopback http, control/whitespace chars, unsafe hostnames, and URLs with credentials, query, or hash", () => {
  const invalid = [
    "http://api.orbyn.dev",
    "http://192.168.1.10:8080",
    "ftp://api.orbyn.dev",
    "https://user:pass@api.orbyn.dev",
    "https://user@api.orbyn.dev",
    "https://api.orbyn.dev?foo=bar",
    "https://api.orbyn.dev#section",
    "https://api.orbyn.dev\r\nadd_header X-Injected 1;",
    "https://api.\r\norbyn.dev",
    " https://api.orbyn.dev",
    "https://api.orbyn.dev ",
    'https://api"orbyn.dev',
    "https://api;orbyn.dev",
    "https://api$host.orbyn.dev",
    "https://api'orbyn.dev",
    "not-a-url",
  ];
  for (const url of invalid) {
    assert.throws(
      () => buildSecurityHeaders(BASIC_HTML, url),
      /VITE_ENGINE_URL/,
      `expected rejection for ${JSON.stringify(url)}`,
    );
  }
});

test("hashes inline scripts with CRLF normalization and ignores external scripts", () => {
  const inlineCode = "window.__theme = 'dark';\r\nconsole.log('ready');";
  const html = `<!doctype html>
<html>
  <head>
    <script>${inlineCode}</script>
  </head>
  <body>
    <script type="module" src="/assets/app.js"></script>
  </body>
</html>`;
  const expectedHash = `'sha256-${createHash("sha256").update(inlineCode.replace(/\r\n?/g, "\n")).digest("base64")}'`;
  const conf = buildSecurityHeaders(html, "https://api.orbyn.dev");
  assert.ok(
    conf.includes(`script-src 'self' ${expectedHash} 'wasm-unsafe-eval';`),
  );
});

test("CLI writes security headers file from index.html and VITE_ENGINE_URL", async () => {
  const dir = await mkdtemp(join(tmpdir(), "notes-headers-test-"));
  try {
    const indexPath = join(dir, "index.html");
    const outPath = join(dir, "headers.conf");
    await writeFile(indexPath, BASIC_HTML);
    const scriptPath = fileURLToPath(new URL("./headers.mjs", import.meta.url));
    const res = spawnSync(process.execPath, [scriptPath, indexPath, outPath], {
      env: { ...process.env, VITE_ENGINE_URL: "https://api.orbyn.dev" },
      encoding: "utf8",
    });
    assert.equal(res.status, 0, res.stderr);
    const out = await readFile(outPath, "utf8");
    assert.match(
      out,
      /connect-src 'self' https:\/\/api\.orbyn\.dev wss:\/\/api\.orbyn\.dev;/,
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
