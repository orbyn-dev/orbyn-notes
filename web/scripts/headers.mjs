// Writes the nginx security headers for one build: node scripts/headers.mjs <index.html> <out>
//
// The policy allows the page's own files, the engine the build was made for
// (VITE_ENGINE_URL) and nothing else. Any inline <script> tags in index.html are
// allowed only by their SHA-256 hash. The engine's WebAssembly module needs
// 'wasm-unsafe-eval', which does not allow eval().
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);
const SAFE_HOSTNAME =
  /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*|\[::1\])$/i;
const CONTROL_OR_WHITESPACE = /[\u0000-\u0020\u007f]/;

export function resolveConnectSources(engineUrl) {
  const connect = ["'self'"];
  if (engineUrl === undefined || engineUrl === "") return connect;
  if (typeof engineUrl !== "string" || CONTROL_OR_WHITESPACE.test(engineUrl)) {
    throw new Error(
      "VITE_ENGINE_URL must not contain control characters or whitespace",
    );
  }

  let url;
  try {
    url = new URL(engineUrl);
  } catch {
    throw new Error(`Invalid VITE_ENGINE_URL: ${engineUrl}`);
  }

  const isHttps = url.protocol === "https:";
  const isLoopbackHttp =
    url.protocol === "http:" && LOOPBACK_HOSTS.has(url.hostname);

  if (!isHttps && !isLoopbackHttp) {
    throw new Error(
      "VITE_ENGINE_URL must be an https:// address or loopback http:// (localhost, 127.0.0.1, [::1])",
    );
  }
  if (!SAFE_HOSTNAME.test(url.hostname)) {
    throw new Error("VITE_ENGINE_URL hostname contains disallowed characters");
  }
  if (url.username || url.password || url.search || url.hash) {
    throw new Error(
      "VITE_ENGINE_URL must not contain credentials, query parameters, or a hash fragment",
    );
  }

  connect.push(url.origin);
  if (isHttps) {
    connect.push(url.origin.replace(/^https:/, "wss:"));
  }
  return connect;
}

export function buildSecurityHeaders(html, engineUrl = "") {
  const inline = [
    ...html.matchAll(/<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/gi),
  ].map((m) => m[1]);

  // Browsers hash inline scripts after HTML parsing normalizes CRLF and CR to LF.
  const hashes = inline.map(
    (code) =>
      `'sha256-${createHash("sha256").update(code.replace(/\r\n?/g, "\n")).digest("base64")}'`,
  );

  const scriptSrc = ["'self'", ...hashes, "'wasm-unsafe-eval'"].join(" ");
  const connectSrc = resolveConnectSources(engineUrl).join(" ");

  const csp = [
    "default-src 'self'",
    `script-src ${scriptSrc}`,
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self'",
    "img-src 'self' data: blob:",
    `connect-src ${connectSrc}`,
    "object-src 'none'",
    "frame-src 'none'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join("; ");

  return `# Sent on every response. Written by scripts/headers.mjs for this build.
add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
add_header X-Frame-Options "DENY" always;
add_header X-Content-Type-Options "nosniff" always;
add_header Referrer-Policy "no-referrer" always;
add_header Cross-Origin-Opener-Policy "same-origin" always;
add_header Permissions-Policy "camera=(), microphone=(), geolocation=(), interest-cohort=()" always;
add_header Content-Security-Policy "${csp}" always;
`;
}

if (
  process.argv[1] &&
  fileURLToPath(import.meta.url) === resolve(process.argv[1])
) {
  const [indexPath, outPath] = process.argv.slice(2);
  if (!indexPath || !outPath) {
    throw new Error("usage: node scripts/headers.mjs <index.html> <out>");
  }
  const html = readFileSync(indexPath, "utf8");
  writeFileSync(outPath, buildSecurityHeaders(html, process.env.VITE_ENGINE_URL));
}
