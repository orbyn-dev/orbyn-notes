// Checks the Graph page in Chrome: node tests/integration/graph-browser.mjs [speed]
// It builds the page and serves it with the desktop app's security policy.
import { chromium, expect } from "@playwright/test";
import react from "@vitejs/plugin-react";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { build, preview } from "vite";

const output = process.env.NOTES_UI_OUTPUT ?? "test-results/graph-browser",
  outDir = `${output}/built`,
  speed = process.argv[2] === "speed",
  policy = JSON.parse(await readFile("src-tauri/tauri.conf.json", "utf8")).app.security.csp,
  common = { configFile: false, logLevel: "error" };
await mkdir(output, { recursive: true });
await build({
  ...common,
  plugins: [react()],
  build: { outDir, emptyOutDir: true, rollupOptions: { input: "tests/integration/graph-browser.html" } },
});
const server = await preview({
    ...common,
    build: { outDir },
    preview: { host: "127.0.0.1", port: 0, headers: { "Content-Security-Policy": policy } },
  }),
  base = `${server.resolvedUrls.local[0]}tests/integration/graph-browser.html`,
  // Frame times are only real in a visible window.
  browser = await chromium.launch({ channel: "chrome", headless: !speed }),
  problems = [];

const opened = [];
async function open(options = {}, search = "") {
  const context = await browser.newContext({ viewport: { width: 1160, height: 760 }, ...options }),
    page = await context.newPage();
  page.setDefaultTimeout(20_000);
  opened.push(page);
  page.on("pageerror", (error) => problems.push(error.message));
  page.on("console", (message) => {
    // Vite puts the smallest font files inside the CSS, which the policy already
    // blocks in the whole app. The graph must add nothing to that.
    if (/Content Security Policy/.test(message.text()) && !message.text().startsWith("Loading the font 'data:"))
      problems.push(message.text().slice(0, 300));
  });
  await page.goto(base + search);
  return page;
}
const theme = (page, value) => page.evaluate((name) => (document.documentElement.dataset.theme = name), value);
async function still(page) {
  await page.waitForTimeout(500);
  await expect(page.getByText("Arranging notes…")).toHaveCount(0, { timeout: 20_000 });
  await page.waitForTimeout(450);
}
async function shots(page, name) {
  if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth))
    problems.push(`${name}: sideways overflow`);
  for (const value of ["light", "dark", "dim"]) {
    await theme(page, value);
    await page.waitForTimeout(200);
    await page.screenshot({ path: `${output}/${name}-${value}.png` });
  }
}
async function started(page) {
  await expect(page.getByRole("button", { name: "New note", exact: true }).first()).toBeVisible();
}
const canvas = (page) => page.getByRole("application", { name: /^Note graph/ });
async function openGraph(page) {
  await page.getByRole("button", { name: "Graph", exact: true }).first().click();
  const check = page.getByRole("button", { name: "Continue verification" });
  await expect(check.or(canvas(page)).or(page.getByRole("table"))).toBeVisible();
  if (await check.count()) await check.click();
}
/** Moves the mouse over the canvas until it is on a dot, as a person would. */
async function pointAtDot(page) {
  const box = await canvas(page).boundingBox();
  for (let y = box.y + 30; y < box.y + box.height - 30; y += 9)
    for (let x = box.x + 30; x < box.x + box.width - 80; x += 9) {
      await page.mouse.move(x, y);
      if ((await canvas(page).getAttribute("data-pointing")) === "true") return { x, y };
    }
  throw new Error("No dot found under the mouse.");
}

async function journey(options, name) {
  const page = await open(options),
    requests = [];
  page.on("request", (request) => requests.push(request.url()));
  await started(page);
  const early = await page.evaluate(() => performance.getEntriesByType("resource").map((r) => r.name));
  if (early.some((url) => /GraphView|GraphCanvas|layout\.worker/.test(url)))
    problems.push("Graph code loaded before Graph was opened");
  await openGraph(page);
  await still(page);
  if (!requests.some((url) => /layout\.worker/.test(url))) problems.push("The layout worker was not used");
  await expect(page.getByText("48 notes · 55 links")).toBeVisible();
  await shots(page, name);

  const at = await pointAtDot(page);
  await expect(page.locator(".graph-card")).toBeVisible();
  await shots(page, `${name}-highlight`);
  // A drag moves the view and opens nothing.
  await page.mouse.down();
  await page.mouse.move(at.x + 40, at.y + 30, { steps: 4 });
  await page.mouse.up();
  await expect(canvas(page)).toBeVisible();
  await page.getByRole("button", { name: "Fit graph" }).click();
  await still(page);
  const dot = await pointAtDot(page);
  await page.mouse.click(dot.x, dot.y);
  await expect(page.getByLabel("Note title")).toBeVisible();
  await page.getByRole("button", { name: "Back to notes" }).click();
  await expect(canvas(page)).toBeVisible();

  await canvas(page).focus();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowLeft");
  const said = page.locator(".graph-said");
  await expect(said).toContainText("Linked from");
  const title = (await said.textContent()).split(". Linked from")[0];
  await shots(page, `${name}-keyboard`);
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("Note title")).toHaveValue(title);
  await page.getByRole("button", { name: "Back to notes" }).click();

  await page.getByRole("button", { name: "Colour by tag" }).click();
  await page.mouse.move(2, 2);
  await still(page);
  await shots(page, `${name}-tags`);
  await page.getByRole("button", { name: "Colour by tag" }).click();
  await page.getByRole("searchbox", { name: "Find a note" }).fill("biology");
  await still(page);
  await shots(page, `${name}-find`);
  await page.getByRole("searchbox", { name: "Find a note" }).fill("");

  // Every save needs a new link check, as in Linked.
  await page.evaluate(() => window.__graph.link("Wi-Fi details", "Reading list"));
  await page.getByRole("button", { name: "Continue verification" }).click();
  await expect(page.getByText("48 notes · 56 links")).toBeVisible();
  await page.evaluate(() => window.__graph.trash("Reading list"));
  await page.getByRole("button", { name: "Continue verification" }).click();
  await expect(page.getByText(/^47 notes/)).toBeVisible();
  await page.getByRole("button", { name: "List", exact: true }).click();
  await expect(page.getByRole("row")).toHaveCount(48);
  await expect(page.getByRole("button", { name: "Reading list" })).toHaveCount(0);
  await shots(page, `${name}-list`);
  // The rows use grid layout, so check a screen reader still gets a table.
  const { nodes } = await (await page.context().newCDPSession(page)).send("Accessibility.getFullAXTree"),
    roles = (role) => nodes.filter((node) => !node.ignored && node.role?.value === role).length;
  if (roles("table") !== 1 || roles("row") !== 48 || roles("cell") !== 47 * 4 || roles("columnheader") !== 4)
    problems.push(`The list lost its table: ${["table", "row", "cell", "columnheader"].map((r) => `${r} ${roles(r)}`)}`);
  await page.getByRole("button", { name: "Graph", exact: true }).last().click();
  await still(page);
  await page.evaluate(() => window.__graph.erase());
  await expect(canvas(page)).toHaveCount(0);
  const left = await page.locator("body").innerText();
  if (/Biology|Lisbon|Weekly plan/.test(left)) problems.push("A title stayed on the page after the erase");
  await page.context().close();
}
async function narrow() {
  const page = await open({ viewport: { width: 800, height: 760 } });
  await started(page);
  const menu = page.getByRole("button", { name: "Open navigation" });
  if (await menu.isVisible()) await menu.click();
  await openGraph(page);
  await still(page);
  await shots(page, "narrow");
  await page.context().close();
}
async function phone() {
  const page = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await started(page);
  const menu = page.getByRole("button", { name: /navigation|sidebar|menu/i });
  if (!(await page.getByRole("button", { name: "Graph", exact: true }).first().isVisible())) await menu.first().click();
  await openGraph(page);
  await expect(page.getByRole("table")).toBeVisible();
  await shots(page, "phone-list");
  await page.getByRole("button", { name: "Graph", exact: true }).last().click();
  await still(page);
  await shots(page, "phone");
  await page.context().close();
}
async function states() {
  for (const [name, search] of [
    ["loading", "?state=loading"],
    ["checking", "?state=pending"],
    ["paused", "?state=paused-limit"],
    ["repair", "?state=invalid"],
    ["failed", "?state=failed"],
    ["no-notes", "?state=ready"],
    ["no-links", "?state=ready&notes=5"],
    ["large", "?state=ready&notes=2500&links=6000"],
  ]) {
    const page = await open({}, search);
    await expect(page.locator(".graph-message, .graph-canvas canvas[data-ready]").first()).toBeVisible();
    if (name === "large") await still(page);
    await shots(page, `state-${name}`);
    await page.context().close();
  }
}

/** Frame gaps while `act` runs. */
async function frames(page, act) {
  await page.evaluate(() => {
    const gaps = (window.__gaps = []);
    let last = performance.now();
    window.__watch = true;
    const tick = (now) => {
      gaps.push(now - last);
      last = now;
      if (window.__watch) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await act();
  const gaps = await page.evaluate(() => {
    window.__watch = false;
    return window.__gaps.slice(10);
  });
  return {
    frames: gaps.length,
    under20ms: Number((gaps.filter((gap) => gap < 20).length / gaps.length).toFixed(4)),
    seconds: Number((gaps.reduce((sum, gap) => sum + gap, 0) / 1000).toFixed(1)),
    longestMs: Number(Math.max(...gaps).toFixed(1)),
  };
}
async function moveAbout(page) {
  const box = await canvas(page).boundingBox(),
    x = box.x + box.width / 2,
    y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  for (let i = 0; i < 12; i++) await page.mouse.wheel(0, -100);
  await page.mouse.down();
  for (let i = 0; i < 90; i++) await page.mouse.move(x + Math.sin(i / 10) * 220, y + Math.cos(i / 10) * 140);
  await page.mouse.up();
  for (let i = 0; i < 12; i++) await page.mouse.wheel(0, 100);
  for (let i = 0; i < 90; i++) await page.mouse.move(x + Math.sin(i / 12) * 300, y + Math.cos(i / 9) * 180);
}
async function measure() {
  const results = {};
  for (const [notes, links] of [[2000, 6000], [10000, 100000]]) {
    const page = await open({}, `?state=ready&notes=${notes}&links=${links}`);
    const canvasReady = page.locator(".graph-canvas canvas[data-ready]");
    await expect(canvasReady).toBeVisible();
    if (notes > 2000) await page.getByRole("button", { name: "Show unlinked" }).click();
    await page.getByRole("button", { name: "Colour by tag" }).click();
    const settling = await frames(page, async () => {
      await page.waitForTimeout(500);
      await expect(page.getByText("Arranging notes…")).toHaveCount(0, { timeout: 40_000 });
    });
    await canvas(page).focus();
    await page.keyboard.press("ArrowRight"); // highlight on
    results[`${notes}/${links}`] = {
      settling,
      moving: await frames(page, async () => {
        for (let i = 0; i < 3; i++) await moveAbout(page);
      }),
    };
    await page.screenshot({ path: `${output}/speed-${notes}.png` });
    if (notes > 2000) {
      const started = performance.now();
      await page.getByRole("button", { name: "List", exact: true }).click();
      await expect(page.getByRole("row").nth(5)).toBeVisible();
      const openMs = Math.round(performance.now() - started);
      const list = page.locator(".graph-list");
      results.list = {
        openMs,
        scrolling: await frames(page, () =>
          list.evaluate(async (node) => {
            for (let i = 0; i < 180; i++) {
              node.scrollTop += 900; // about 20 rows a frame, faster than a person
              await new Promise(requestAnimationFrame);
            }
          })),
      };
    }
    await page.context().close();
  }
  await writeFile(`${output}/speed.json`, JSON.stringify(results, null, 2));
  console.log(JSON.stringify(results, null, 1));
  const small = results["2000/6000"].moving,
    big = results["10000/100000"].moving;
  if (small.under20ms < 0.99) problems.push(`2,000 notes: only ${small.under20ms * 100}% of frames under 20 ms`);
  if (big.longestMs >= 100) problems.push(`10,000 notes: longest frame ${big.longestMs} ms`);
  if (results.list.openMs > 1000) problems.push(`List opened in ${results.list.openMs} ms`);
  if (results.list.scrolling.longestMs >= 100) problems.push(`List scroll frame ${results.list.scrolling.longestMs} ms`);
}
try {
  if (speed) await measure();
  else {
    const jobs = [
        ["mouse and keyboard", journey({}, "graph")],
        ["reduced motion", journey({ reducedMotion: "reduce" }, "reduced")],
        ["narrow", narrow()],
        ["phone", phone()],
        ["states", states()],
      ],
      done = await Promise.allSettled(jobs.map(([, job]) => job));
    done.forEach((result, i) => {
      if (result.status === "rejected") problems.push(`${jobs[i][0]}: ${result.reason}`);
    });
  }
  for (const [i, page] of opened.entries())
    if (!page.isClosed()) {
      await page.screenshot({ path: `${output}/failure-${i}.png` });
      problems.push((await page.locator("body").innerText()).slice(0, 1500));
    }
} finally {
  await browser.close();
  await server.close();
}
if (problems.length) {
  console.error(problems.join("\n\n"));
  process.exitCode = 1;
} else console.log(speed ? "Graph speed passed" : "Graph browser check passed");
