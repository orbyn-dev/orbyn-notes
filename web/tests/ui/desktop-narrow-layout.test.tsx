import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DesktopShell } from "../../src/desktop/DesktopShell";
import { connectWindow, isDesktop } from "../../src/desktop/window";
import { Workspace } from "../../src/ui/Workspace";
import type { NotesStore } from "../../src/domain/contracts";

vi.mock("../../src/desktop/window", () => ({ isDesktop: vi.fn(), connectWindow: vi.fn() }));

/**
 * jsdom has no layout and ignores media queries, so this resolves the cascade itself: it reads the app's
 * stylesheets, treats width media queries as true or false for the window width under test, and picks the
 * winning declaration by importance, specificity and source order. The DOM is the real desktop shell with
 * the Workspace inside the same `.notes-entry-layout` wrapper App renders.
 */
const found = [resolve(process.cwd(), "src"), resolve(process.cwd(), "web/src")].find((dir) =>
  existsSync(join(dir, "styles", "app.css")),
);
if (found === undefined) throw new Error(`No src/styles under ${process.cwd()}`);
const srcRoot: string = found;

function cssFiles(): string[] {
  const styles = readdirSync(join(srcRoot, "styles"))
    .filter((file) => file.endsWith(".css") && file !== "app.css")
    .sort()
    .map((file) => join(srcRoot, "styles", file));
  // main.tsx loads app.css first; the desktop shell's sheet comes with DesktopShell.
  return [join(srcRoot, "styles", "app.css"), ...styles, join(srcRoot, "desktop", "desktop.css")];
}

type Declaration = { selector: string; value: string; important: boolean; order: number };

function mediaApplies(condition: string, width: number): boolean {
  return condition.split(",").some((query) => {
    const parts = query.trim().toLowerCase().split(/\s+and\s+/);
    return parts.every((part) => {
      const match = /^\((min|max)-width:\s*(\d+(?:\.\d+)?)px\)$/.exec(part.trim());
      if (!match) return false; // motion, forced colours, hover, print: off in this check
      const limit = Number(match[2]);
      return match[1] === "min" ? width >= limit : width <= limit;
    });
  });
}

let sheets: CSSStyleSheet[] | undefined;
function parsedSheets(): CSSStyleSheet[] {
  sheets ??= cssFiles().map((file) => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(readFileSync(file, "utf8"));
    return sheet;
  });
  return sheets;
}

function collect(property: string, width: number): Declaration[] {
  const declarations: Declaration[] = [];
  let order = 0;
  const walk = (rules: CSSRuleList) => {
    for (const rule of Array.from(rules)) {
      if (rule instanceof CSSMediaRule) {
        if (mediaApplies(rule.conditionText ?? rule.media.mediaText, width)) walk(rule.cssRules);
      } else if (rule instanceof CSSStyleRule) {
        const value = rule.style.getPropertyValue(property);
        if (value)
          declarations.push({
            selector: rule.selectorText,
            value: value.trim(),
            important: rule.style.getPropertyPriority(property) === "important",
            order: order++,
          });
      }
    }
  };
  for (const sheet of parsedSheets()) walk(sheet.cssRules);
  return declarations;
}

/** Specificity of one complex selector as [ids, classes, types]. */
function specificity(selector: string): [number, number, number] {
  let s = selector.replace(/::?(before|after|placeholder|selection|marker|first-line|first-letter)\b/g, "");
  const total: [number, number, number] = [0, 0, 0];
  const add = (other: [number, number, number]) => { total[0] += other[0]; total[1] += other[1]; total[2] += other[2]; };
  // :is/:not/:has take their most specific argument; :where adds nothing.
  s = s.replace(/:(is|not|has|where)\(((?:[^()]|\([^()]*\))*)\)/g, (_, name: string, args: string) => {
    if (name !== "where") {
      const best = args
        .split(",")
        .map((arg) => specificity(arg.trim()))
        .sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2])
        .pop();
      if (best) add(best);
    }
    return " ";
  });
  s = s.replace(/\[[^\]]*\]/g, () => (total[1]++, " "));
  s = s.replace(/#[\w-]+/g, () => (total[0]++, " "));
  s = s.replace(/\.[\w-]+/g, () => (total[1]++, " "));
  s = s.replace(/:[\w-]+(\([^)]*\))?/g, () => (total[1]++, " "));
  s.replace(/(^|[\s>+~])([a-zA-Z][\w-]*)/g, (_, __, tag: string) => (total[2]++, ""));
  return total;
}

function matchingSpecificity(element: Element, selectorList: string): [number, number, number] | null {
  let best: [number, number, number] | null = null;
  for (const selector of selectorList.split(/,(?![^(]*\))/)) {
    let matches = false;
    try {
      matches = element.matches(selector.trim());
    } catch {
      continue; // a selector jsdom cannot parse never decides these properties
    }
    if (!matches) continue;
    const spec = specificity(selector.trim());
    if (!best || compare(spec, best) > 0) best = spec;
  }
  return best;
}

function compare(a: [number, number, number], b: [number, number, number]): number {
  return a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
}

function computed(element: Element, property: string, width: number): string | undefined {
  let winner: { value: string; important: boolean; spec: [number, number, number]; order: number } | undefined;
  for (const declaration of collect(property, width)) {
    const spec = matchingSpecificity(element, declaration.selector);
    if (!spec) continue;
    const candidate = { ...declaration, spec };
    if (!winner) {
      winner = candidate;
      continue;
    }
    const byRank = compare(spec, winner.spec);
    const beats =
      candidate.important !== winner.important ? candidate.important : byRank !== 0 ? byRank > 0 : candidate.order > winner.order;
    if (beats) winner = candidate;
  }
  return winner?.value;
}

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  vi.mocked(isDesktop).mockReturnValue(true);
  vi.mocked(connectWindow).mockResolvedValue({
    minimize: vi.fn(async () => {}),
    toggleMaximize: vi.fn(async () => {}),
    isMaximized: async () => false,
    close: vi.fn(async () => {}),
    startDragging: vi.fn(async () => {}),
    showSystemMenu: vi.fn(async () => {}),
    finishClose: vi.fn(async () => {}),
    dispose: vi.fn(),
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function renderLibrary() {
  const mutation = vi.fn(async () => {
    throw new Error("Unexpected write");
  });
  const store: NotesStore = {
    list: async () => [],
    get: async () => null,
    create: mutation,
    update: mutation,
    trash: mutation,
    restore: mutation,
    erase: mutation,
    subscribe: () => () => {},
    persistence: () => ({ status: "ready" }),
    close: vi.fn(),
  };
  render(
    <DesktopShell>
      <div className="notes-entry-layout">
        <Workspace
          store={store}
          session={{ accountId: "synthetic", deviceId: "synthetic", email: "test@example.invalid", deviceState: "trusted" }}
          onSignOut={async () => {}}
        />
      </div>
    </DesktopShell>,
  );
  const sidebar = await screen.findByLabelText("Notes navigation");
  const app = sidebar.closest(".app")!;
  expect(app.parentElement).toHaveClass("notes-entry-layout");
  return { app, sidebar, sheet: app.querySelector(".sheet")! };
}

describe("desktop library below 900px", () => {
  // 640 is the window's minWidth in src-tauri/tauri.conf.json; 899 is the last width of the phone query.
  it.each([640, 768, 899, 1200])("keeps the sidebar beside the sheet at %ipx", async (width) => {
    const { app, sidebar, sheet } = await renderLibrary();
    expect(computed(app, "display", width)).toBe("grid");
    expect(computed(app, "grid-template-columns", width)).toMatch(/^var\(--sidebar-width, 224px\) minmax\(0(px)?, 1fr\)$/);
    expect(computed(sidebar, "display", width)).toBe("flex");
    expect(computed(sidebar, "position", width)).toBe("relative");
    expect(computed(sheet, "margin", width)).toMatch(/^0(px)?$/);
    const header = document.querySelector(".mobile-header");
    if (header) expect(computed(header, "display", width)).toBe("none");
  });
});
