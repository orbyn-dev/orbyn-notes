# Deployment

Orbyn Notes is being built; no public release is available. This guide covers the runtime model, local and staging workflows, static web hosting for `notes.orbyn.dev`, Windows desktop packaging, environment variables, and verification checks.

For product-line setup and cross-app architecture, see [orbyn-doc](https://github.com/orbyn-dev/orbyn-doc). See also [architecture](architecture.md), [web beta staging](beta-staging.md), [local Windows shell](windows.md), and the [ecosystem sync test contract](../web/docs/ecosystem-sync-test.md).

## 1. Domains and runtime model

| Surface | Origin / identity | Runtime model |
| --- | --- | --- |
| Production web (target) | `https://notes.orbyn.dev` | Static SPA (`web/dist/`) built with React 19, Vite 8, TypeScript, bundled fonts, and pinned `orbyn-engine` WASM |
| Account / engine API | `http://127.0.0.1:8080` (local) / `https://api.orbyn.dev` (prod) | Configured at build time via `VITE_ENGINE_URL` for OPAQUE auth and device/account flows |
| Desktop shell (local Windows) | `com.kinqsradio.orbyn.notes` | Tauri 2 / WebView2 (`web/src-tauri/`) embedding `web/dist/` and WASM; offline-only (`VITE_ENGINE_URL=""`) |

Key runtime properties:

- **Offline shell:** In production web builds (`import.meta.env.PROD && !isTauri()`), [vite.config.ts](../web/vite.config.ts) generates `sw.js` precaching the versioned application-shell allowlist (HTML, JS, CSS, fonts, and WASM). `sw.js` never caches account/API requests, notes, sessions, or exports.
- **Browser storage:** Sealed device keys and the encrypted library live in origin-bound IndexedDB with a non-extractable WebCrypto HMAC wrapping key. Clearing site data or changing origins removes local keys and notes.
- **Sync status:** Default web beta builds do **not** upload or sync notes (`docs/beta-staging.md`). Cross-device sync remains unshipped; setting `VITE_ECOSYSTEM_SYNC=1` enables the development-only Notes ↔ Planner sync test (`web/docs/ecosystem-sync-test.md`).
- **Missing engine behavior:** When `VITE_ENGINE_URL` is unset, account entry fails visibly (`Set VITE_ENGINE_URL to connect to the account service.`), while an already-retained local library or local/sample workspace can still open offline.

## 2. Local and staging

Requirements: Node.js 24 (`engines.node`: `^24.15.0 || >=26.0.0` in [web/package.json](../web/package.json)).

Run commands from `web/`:

```sh
npm ci
npm run check
npm test
npm run build
```

Exact scripts defined in [web/package.json](../web/package.json):

| Command | Action / port | Notes |
| --- | --- | --- |
| `npm run dev` | `vite --host 127.0.0.1 --port 5177` | Local web dev server (`http://127.0.0.1:5177`) |
| `npm run desktop:frontend` | `vite --host 127.0.0.1 --port 5179 --strictPort` | Tauri `beforeDevCommand` / `devUrl` (`http://127.0.0.1:5179`) |
| `npm run check` | `tsc --noEmit` | Full TypeScript typecheck |
| `npm test` | `vitest run` | Unit and storage test suite |
| `npm run check:data` | `tsc --noEmit -p tsconfig.data.json` | Foundation account/storage typecheck |
| `npm run test:data` | `vitest run --config vitest.data.config.ts` | Foundation account/storage tests |
| `npm run verify:engine` | `node scripts/verify-engine.mjs` | Verifies [engine-pin.json](../web/engine-pin.json) patch and WASM SHA-256 digests |
| `npm run build` | `vite build` | Builds static bundle and `sw.js` to `web/dist/` |
| `npm run test:e2e` | `playwright test` | Loopback E2E against `NOTES_E2E_URL` (default `http://127.0.0.1:5176`) |
| `npm run desktop:build` | `node scripts/desktop-build.mjs` | Windows Tauri debug build (`-- --release` for release) |

### Local preview and staging notes

- `web/package.json` does not define a `preview` script. To serve `web/dist/` locally on the port expected by [playwright.config.ts](../web/playwright.config.ts), run:
  ```sh
  npx vite preview --host 127.0.0.1 --port 5176
  ```
  (Omitting `--port` uses Vite's default preview port `4173`.)
- **Local engine:** Point `VITE_ENGINE_URL` at a local `orbyn-engine` instance (for example `http://127.0.0.1:8080`) before building or starting Vite, and configure `orbyn-engine` CORS to allow the Notes loopback origin.
- **Staging:** Set `VITE_ENGINE_URL` to the approved staging engine `https://` origin **before** `npm run build` (Vite inlines `VITE_*` values into the bundle). Keep staging and production account services separate, leave `orbyn-engine` in invite mode (`ORBYN_SIGNUP=invite`), and follow the pre-invite checklist in [beta-staging.md](beta-staging.md).
- **Opt-in ecosystem sync test:** Build with `VITE_ECOSYSTEM_SYNC=1`, `VITE_ENGINE_URL`, and `VITE_PLANNER_URL` as documented in [web/docs/ecosystem-sync-test.md](../web/docs/ecosystem-sync-test.md). Web builds only; allow both loopback origins in the local engine's CORS configuration.

## 3. Production web deployment

> **Note:** No `Dockerfile`, `nginx.conf`, `_headers`, or `wrangler.toml` is committed in this repository. Production builds output static files to `web/dist/`, which can be served by Docker/nginx or Cloudflare Pages using the rules below.

### Build

From `web/`:

```sh
npm ci
VITE_ENGINE_URL=https://api.orbyn.dev npm run build
```

Output directory: `web/dist/` (contains `index.html`, `sw.js`, hashed JS/CSS/font/WASM files under `assets/`, icons, and `third-party-notices.txt`).

### Required HTTP headers, MIME types, and caching

Derived from [beta-staging.md](beta-staging.md) and the packaged security baseline in [tauri.conf.json](../web/src-tauri/tauri.conf.json):

- **Origin & TLS:** Serve `https://notes.orbyn.dev` exclusively over HTTPS on a stable origin (IndexedDB and WebCrypto wrapping keys are origin-bound). Configure `orbyn-engine` CORS to allow `https://notes.orbyn.dev`.
- **WASM MIME type:** Serve `.wasm` files as `application/wasm`.
- **Content-Security-Policy:**
  ```text
  default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data: blob:; connect-src 'self' https://api.orbyn.dev; object-src 'none'; frame-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'
  ```
  Replace `https://api.orbyn.dev` with the exact `VITE_ENGINE_URL` origin in staging. Never add unrestricted `'unsafe-eval'`.
- **Additional security headers:**
  - `X-Frame-Options: DENY`
  - `X-Content-Type-Options: nosniff`
  - `Referrer-Policy: no-referrer`
  - `Strict-Transport-Security: max-age=31536000; includeSubDomains`
- **Cache-Control:**
  - `/index.html` and `/sw.js`: `Cache-Control: no-cache` (must revalidate so updates are discovered cleanly; `sw.js` waits for open tabs to close before replacing a running editor).
  - `/assets/*` (content-hashed files): `Cache-Control: public, max-age=31536000, immutable`.
- **SPA fallback:** Serve `/index.html` for navigation requests (`/` and client routes), without rewriting missing `/assets/*.js`, `.wasm`, or static file paths to HTML.

### Option A: Docker + nginx recipe

If containerizing `web/dist/` (build context at repository root):

```dockerfile
FROM node:24-alpine AS build
WORKDIR /app/web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web/ ./
ARG VITE_ENGINE_URL=https://api.orbyn.dev
ENV VITE_ENGINE_URL=${VITE_ENGINE_URL}
RUN npm run verify:engine && npm run build

FROM nginx:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/web/dist /usr/share/nginx/html
EXPOSE 8080
```

Example `nginx.conf` (ensures `application/wasm`, immutable asset caching, no-cache entry/SW, SPA fallback, and CSP):

```nginx
server {
    listen 8080;
    server_name notes.orbyn.dev;
    root /usr/share/nginx/html;
    index index.html;

    # nginx 1.27 mime.types already maps .wasm -> application/wasm
    include /etc/nginx/mime.types;

    add_header X-Frame-Options "DENY" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header Referrer-Policy "no-referrer" always;
    add_header Content-Security-Policy "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data: blob:; connect-src 'self' https://api.orbyn.dev; object-src 'none'; frame-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'" always;

    location = /index.html {
        add_header Cache-Control "no-cache" always;
        add_header X-Frame-Options "DENY" always;
        add_header X-Content-Type-Options "nosniff" always;
        add_header Referrer-Policy "no-referrer" always;
        add_header Content-Security-Policy "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data: blob:; connect-src 'self' https://api.orbyn.dev; object-src 'none'; frame-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'" always;
    }

    location = /sw.js {
        add_header Cache-Control "no-cache" always;
        add_header X-Content-Type-Options "nosniff" always;
    }

    location /assets/ {
        try_files $uri =404;
        add_header Cache-Control "public, max-age=31536000, immutable" always;
        add_header X-Content-Type-Options "nosniff" always;
    }

    location / {
        try_files $uri $uri/ /index.html;
    }
}
```

### Option B: Cloudflare Pages / DNS / SSL / headers

- **Pages build settings:**
  - Root directory: `web`
  - Build command: `npm ci && npm run build`
  - Build output directory: `dist`
  - Environment variables: `NODE_VERSION=24`, `VITE_ENGINE_URL=https://api.orbyn.dev` (production) or staging engine URL (preview/staging).
- **DNS:** Add a `CNAME` record for `notes.orbyn.dev` pointing to `<project>.pages.dev` (or the proxied origin host if self-hosting Docker).
- **SSL/TLS:** Set Cloudflare SSL/TLS mode to **Full (strict)**, enable **Always Use HTTPS**, and enable HSTS (`max-age=31536000; includeSubDomains`).
- **Headers (`_headers` or Transform Rules):** Configure Cloudflare Pages `_headers` (placed in `web/public/_headers` if adopted, or via Transform Rules) to apply the exact `Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Cache-Control: no-cache` on `/index.html` and `/sw.js`, and `Cache-Control: public, max-age=31536000, immutable` on `/assets/*`. Verify `.wasm` responses serve `Content-Type: application/wasm`.

## 4. Desktop packaging

Desktop packaging targets Windows via Tauri 2 / WebView2 (`web/src-tauri/`):

- **App identity:** `com.kinqsradio.orbyn.notes` (`productName`: `Orbyn Notes`, `version`: `0.1.0` in [tauri.conf.json](../web/src-tauri/tauri.conf.json)).
- **Prerequisites:** Windows, Node.js 24, Rust `1.90`+ MSVC (`rust-version = "1.90"` in [Cargo.toml](../web/src-tauri/Cargo.toml)), Visual Studio C++ / Windows SDK, and WebView2.
- **Bundle target:** `nsis` (`bundle.targets: ["nsis"]` in [tauri.conf.json](../web/src-tauri/tauri.conf.json)).
- **Commands (from `web/`):**
  ```sh
  npm ci
  npm run desktop:build             # unsigned debug executable and NSIS installer
  npm run desktop:build -- --release # release compilation
  ```
- **Build behavior ([desktop-build.mjs](../web/scripts/desktop-build.mjs)):**
  - Runs `npm run build` (`beforeBuildCommand`) and embeds `web/dist/` (`frontendDist: "../dist"`).
  - Sets `VITE_ENGINE_URL=""` (the local Windows shell runs offline with an isolated encrypted workspace and no backend endpoint).
  - Writes Cargo build artifacts to `~/.cache/orbyn-notes-native/target` (`CARGO_TARGET_DIR`).
  - Packaged CSP allows `'self'`, `'wasm-unsafe-eval'`, `ipc:`, and `http://ipc.localhost` with no remote `connect-src` origin.

See [windows.md](windows.md) for window capabilities, shortcuts, and local verification steps.

## 5. Environment variables

### Browser build variables (`VITE_*`)

Vite inlines `VITE_*` variables into the static client bundle during `npm run build`. Never place secrets or operator tokens in `VITE_*` variables.

| Variable | Default | Purpose | Source |
| --- | --- | --- | --- |
| `VITE_ENGINE_URL` | Unset (`""` in `desktop:build`) | `orbyn-engine` base URL; accepts `https://...` or loopback `http://` (`localhost`, `127.0.0.1`, `[::1]`) with no credentials, query, or hash | [web/src/account/index.ts](../web/src/account/index.ts) |
| `VITE_ECOSYSTEM_SYNC` | Unset (disabled) | Set to `"1"` to enable the dev-only Notes ↔ Planner sync test | [web/src/App.tsx](../web/src/App.tsx) |
| `VITE_PLANNER_URL` | Unset | Trusted Orbyn Planner app origin for task deep links when `VITE_ECOSYSTEM_SYNC=1` | [web/src/sync/Provider.tsx](../web/src/sync/Provider.tsx) |

### WASM engine build variables (`web/scripts/build-engine.mjs`)

Only needed when rebuilding WASM artifacts from a pinned `orbyn-engine` checkout (not needed for ordinary `npm run build`):

| Variable | Default | Purpose |
| --- | --- | --- |
| `ORBYN_CARGO` | `cargo` | Explicit Cargo executable path |
| `ORBYN_RUSTC` / `RUSTC` | `rustc` | Explicit Rust compiler path (must match `web/engine-pin.json`; compiler wrappers and external `RUSTFLAGS` are rejected) |
| `ORBYN_WASM_BINDGEN` | `wasm-bindgen` | Explicit `wasm-bindgen` CLI path (must match `web/engine-pin.json`) |
| `CARGO_TARGET_DIR` | `<engine-checkout>/target` | Cargo target directory (`desktop-build.mjs` sets `~/.cache/orbyn-notes-native/target`) |

### Verification and test harness variables

Loopback-only variables used by `test:e2e`, `real-backend.test.ts`, and integration scripts (never point at production):

| Variable | Default | Purpose | Source |
| --- | --- | --- | --- |
| `NOTES_E2E_URL` | `http://127.0.0.1:5176` | Loopback URL of the built app for Playwright `test:e2e` | [web/playwright.config.ts](../web/playwright.config.ts) |
| `NOTES_E2E_INVITE` | Unset (test skipped) | Unused synthetic invite code for `tests/integration/beta.spec.ts` | [web/tests/integration/beta.spec.ts](../web/tests/integration/beta.spec.ts) |
| `NOTES_E2E_MAILBOX_DIR` | Unset (test skipped) | Disposable TLS SMTP mailbox directory for `.eml` verification codes | [web/tests/integration/beta.spec.ts](../web/tests/integration/beta.spec.ts) |
| `NOTES_E2E_SCALE` | Unset | Set to `"1"` for the 1,000-note performance profile (LCP < 2500 ms, CLS = 0) | [web/tests/integration/beta.spec.ts](../web/tests/integration/beta.spec.ts) |
| `NOTES_TEST_ENGINE_URL` | Unset (test skipped) | Loopback engine URL for `tests/account/real-backend.test.ts` | [web/tests/account/real-backend.test.ts](../web/tests/account/real-backend.test.ts) |
| `NOTES_TEST_INVITE` | Unset (test skipped) | Synthetic invite code for `tests/account/real-backend.test.ts` | [web/tests/account/real-backend.test.ts](../web/tests/account/real-backend.test.ts) |
| `NOTES_TEST_MAILBOX` | Unset (test skipped) | Disposable mailbox directory for `tests/account/real-backend.test.ts` | [web/tests/account/real-backend.test.ts](../web/tests/account/real-backend.test.ts) |
| `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` | Unset | Optional Chromium binary path for Playwright | [web/playwright.config.ts](../web/playwright.config.ts) |
| `NOTES_PREVIEW_URL` | Per-script loopback URL | Target Vite URL for standalone `web/tests/integration/*.mjs` scripts | [docs/clips-filter-verification.md](clips-filter-verification.md) |
| `NOTES_UI_OUTPUT` | Per-script `test-results/*` | Output directory for standalone UI verification scripts | [docs/clips-filter-verification.md](clips-filter-verification.md) |

### Engine server reference

- `ORBYN_SIGNUP` — Referenced in [beta-staging.md](beta-staging.md) and `RegisterFinish.ts`: `invite` (default on `orbyn-engine`) gates new account sign-ups with invite codes.

## 6. Health checks and verification

Orbyn Notes is a static client SPA and has no app-server `/health` endpoint; engine health checks belong to `orbyn-engine` (see [orbyn-doc](https://github.com/orbyn-dev/orbyn-doc)).

### Build & CI verification

Matches [.github/workflows/ci.yml](../.github/workflows/ci.yml) (run from `web/` on Node.js 24):

```sh
npm ci
npm run verify:engine
node --test scripts/engine-source.test.mjs
npm run check
npm test
npm run build
```

### Loopback end-to-end verification

Serve `web/dist/` on loopback and run Playwright against a local `orbyn-engine` and disposable TLS mailbox:

```sh
npx vite preview --host 127.0.0.1 --port 5176
NOTES_E2E_URL=http://127.0.0.1:5176 \
NOTES_E2E_INVITE=<synthetic-invite> \
NOTES_E2E_MAILBOX_DIR=<disposable-mailbox-dir> \
npm run test:e2e
```

Add `NOTES_E2E_SCALE=1` to run the 1,000-note offline library performance check (`lcp < 2500`, `cls === 0`).

### Post-deploy HTTP & browser checks

Verify the deployed origin (`https://notes.orbyn.dev` or staging URL):

```sh
curl -fsSI https://notes.orbyn.dev/
curl -fsSI https://notes.orbyn.dev/sw.js
```

Confirm:

1. `/` returns HTTP `200` with `Cache-Control: no-cache`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, and the expected `Content-Security-Policy` (with `connect-src` matching `VITE_ENGINE_URL`).
2. `/sw.js` returns HTTP `200` as JavaScript with `Cache-Control: no-cache`.
3. The emitted `.wasm` file under `/assets/` returns HTTP `200` with `Content-Type: application/wasm` and `immutable` caching.
4. In a clean browser profile: account sign-in/sign-up reaches `VITE_ENGINE_URL` without CORS or CSP errors, `navigator.serviceWorker.ready` resolves, an encrypted note survives an offline reload, and no plaintext note payload appears in `localStorage`, `caches`, or diagnostics.
