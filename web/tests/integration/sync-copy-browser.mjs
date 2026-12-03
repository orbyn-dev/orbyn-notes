import { chromium, expect } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";

const base = process.env.NOTES_PREVIEW_URL ?? "http://127.0.0.1:5189";
const output = process.env.NOTES_UI_OUTPUT ?? "test-results/sync-copy";
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ channel: "msedge", headless: true });
const results = [];
try {
  for (const mode of ["local", "test"]) for (const width of [390, 1160]) for (const theme of ["light", "dark", "dim"]) {
    const context = await browser.newContext({ viewport: { width, height: 850 }, serviceWorkers: "block" });
    try {
      const page = await context.newPage(), errors = [];
      page.on("pageerror", error => errors.push(error.message));
      await page.addInitScript(value => {
        localStorage.setItem("notes.theme", value);
        localStorage.setItem("notes.motion", "reduced");
      }, theme);
      await page.goto(`${base}/tests/ui/preview.html?sync-copy=${mode === "test" ? "1" : "0"}`);
      await expect(page.getByRole("heading", { name: "All notes", exact: true })).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      expect(await page.evaluate(() => document.fonts.check('400 14px "Geist"'))).toBe(true);
      const navigation = page.getByRole("button", { name: "Open navigation", exact: true });
      if (await navigation.isVisible()) await navigation.click();
      await page.getByRole("button", { name: "Settings", exact: true }).click();
      const settings = page.getByRole("dialog", { name: "Settings", exact: true });
      await settings.getByRole("button", { name: mode === "test" ? "Sync" : "Sync Planned", exact: true }).click();
      await expect(settings.getByText(mode === "test" ? "Account sync test" : "Notes stay on this device in this beta.", { exact: true })).toBeVisible();
      await expect(settings.locator(".settings-motion-pane[inert]")).toHaveCount(0);
      await expect(settings.locator(".settings-motion-pane")).toHaveCSS("opacity", "1");
      if (mode === "test") await expect(settings.getByText(/This sync test is not a backup/)).toBeVisible();
      const geometry = await settings.evaluate(node => ({ width: node.getBoundingClientRect().width, client: node.clientWidth, scroll: node.scrollWidth }));
      expect(geometry.scroll).toBeLessThanOrEqual(geometry.client + 1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
      await page.screenshot({ path: `${output}/${mode}-${theme}-${width}.png`, fullPage: true });
      await settings.getByRole("button", { name: "Data and export", exact: true }).click();
      await expect(settings.getByText(mode === "test" ? /^Export a copy before clearing browser data\./ : /Local only. Clearing browser data/)).toBeVisible();
      await settings.getByRole("button", { name: "General", exact: true }).click();
      await settings.getByRole("button", { name: "Sign out", exact: true }).click();
      const confirm = page.getByRole("dialog", { name: "Sign out of Notes?", exact: true });
      await expect(confirm.getByText(mode === "test" ? /Copies already uploaded remain with your account/ : /They are not backed up or synced/)).toBeVisible();
      await confirm.getByRole("button", { name: "Cancel", exact: true }).click();
      await settings.getByRole("button", { name: "Done", exact: true }).click();
      await context.setOffline(true);
      if (mode === "test") await expect(page.getByText(/Account sync is unavailable while offline/).first()).toBeVisible();
      else await expect(page.locator(".notes-library-offline")).toHaveText(/Offline · Local only/);
      expect(errors).toEqual([]);
      results.push({ mode, width, theme, geometry, errors, fontLoaded: true });
    } finally { await context.close(); }
  }
  await writeFile(`${output}/results.json`, JSON.stringify(results, null, 2));
  console.log(`Passed ${results.length} labelled copy-fixture cases; no account or network-sync qualification.`);
} finally { await browser.close(); }
