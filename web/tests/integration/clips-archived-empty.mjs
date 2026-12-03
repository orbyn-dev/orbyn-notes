import { chromium, expect } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
const output = process.env.NOTES_UI_OUTPUT;
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const page = await browser.newPage({
    viewport: { width: 1160, height: 800 },
  });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(
    "http://127.0.0.1:5188/tests/integration/clips-browser.html",
    { waitUntil: "networkidle" },
  );
  await page.getByRole("button", { name: "Clips", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "No clips yet" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Save a link", exact: true })
    .first()
    .click();
  const dialog = page.getByRole("dialog", { name: "Save a link" });
  await dialog
    .getByLabel("Clip URL")
    .fill("https://example.test/archived-only");
  await dialog.getByLabel("Title (optional)").fill("Archived fixture");
  await dialog.getByRole("button", { name: "Save link", exact: true }).click();
  await page.getByRole("button", { name: /Archived fixture/ }).click();
  await page.getByRole("button", { name: "Archive", exact: true }).click();
  await page.getByRole("button", { name: "← Back to clips" }).click();
  await expect(
    page.getByRole("heading", { name: "No active clips" }),
  ).toBeVisible();
  await expect(
    page.getByText("Your saved clips are in Archived."),
  ).toBeVisible();
  const filters = page.getByRole("group", { name: "Filter clips" });
  const all = filters.getByRole("button", { name: /^All/ });
  const archived = filters.getByRole("button", { name: /^Archived/ });
  for (const theme of ["light", "dark", "dim"])
    for (const width of [1160, 390]) {
      await page.setViewportSize({ width, height: 844 });
      await page.evaluate((value) => {
        document.documentElement.dataset.theme = value;
      }, theme);
      await expect(
        page.getByRole("heading", { name: "No active clips" }),
      ).toBeVisible();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      await page.screenshot({ path: `${output}/${theme}-${width}.png` });
    }
  await all.focus();
  for (let i = 0; i < 3; i++) await page.keyboard.press("Tab");
  await expect(archived).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(archived).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: /Archived fixture/ }).click();
  await page.getByRole("button", { name: "Unarchive", exact: true }).click();
  await page.getByRole("button", { name: "← Back to clips" }).click();
  await all.focus();
  await page.keyboard.press("Space");
  await expect(
    page.getByRole("button", { name: /Archived fixture/ }),
  ).toBeVisible();
  expect(errors).toEqual([]);
  await writeFile(
    `${output}/result.json`,
    JSON.stringify(
      {
        themes: ["light", "dark", "dim"],
        widths: [1160, 390],
        adapter: "production Clips/WASM/IndexedDB, synthetic account",
        errors,
      },
      null,
      2,
    ),
  );
  console.log("Archived-only browser state and keyboard transition passed.");
} finally {
  await browser.close();
}
