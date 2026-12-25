import { afterEach, describe, expect, it, vi } from "vitest";
import { hasPrimaryModifier, hasWorkspaceModifier, shortcutLabel } from "../../src/ui/shortcuts";
afterEach(() => vi.unstubAllGlobals());
describe("platform shortcuts", () => {
  it.each([["MacIntel", true], ["iPad", true], ["Win32", false], ["Linux x86_64", false]])("uses the primary modifier on %s", (platform, apple) => {
    vi.stubGlobal("navigator", { platform });
    expect(shortcutLabel("N", true)).toBe(apple ? "\u21e7\u2318N" : "Ctrl Shift N");
    expect(hasPrimaryModifier(new KeyboardEvent("keydown", { metaKey: true }))).toBe(apple);
    expect(hasPrimaryModifier(new KeyboardEvent("keydown", { ctrlKey: true }))).toBe(!apple);
    expect(hasPrimaryModifier(new KeyboardEvent("keydown", { ctrlKey: true, metaKey: true }))).toBe(false);
  });
});

it.each(["n", "k"])("preserves browser Ctrl and Meta for %s while desktop follows platform", (key) => {
  vi.stubGlobal("navigator", { platform: "MacIntel" });
  for (const shiftKey of [false, true]) {
    const ctrl = new KeyboardEvent("keydown", { key, ctrlKey: true, shiftKey });
    const meta = new KeyboardEvent("keydown", { key, metaKey: true, shiftKey });
    expect(hasWorkspaceModifier(ctrl, false)).toBe(true);
    expect(hasWorkspaceModifier(meta, false)).toBe(true);
    expect(hasWorkspaceModifier(ctrl, true)).toBe(false);
    expect(hasWorkspaceModifier(meta, true)).toBe(true);
  }
});
