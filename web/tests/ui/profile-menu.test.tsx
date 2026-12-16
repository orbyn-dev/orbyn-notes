import { createRef } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ProfileMenu } from "../../src/desktop/ProfileMenu";
import type { DesktopProfile } from "../../src/desktop/DesktopShell";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(async () => undefined) }));
vi.mock("../../src/desktop/capture", () => ({ openQuickNote: vi.fn(async () => undefined) }));
function setup(kind: DesktopProfile["kind"] = "local") {
  const setTheme = vi.fn(), signOut = vi.fn(), openSettings = vi.fn();
  const profile: DesktopProfile = { kind, label: kind === "local" ? "Local workspace" : "person@example.com", initial: "P", status: "Beta \u00b7 On this device only", theme: "system", setTheme, signOut };
  render(<><ProfileMenu profile={profile} buttonRef={createRef()} openSettings={openSettings} onNotice={vi.fn()} /><button>Outside</button></>);
  const trigger = screen.getByRole("button", { name: "Profile menu" });
  fireEvent.click(trigger);
  return { trigger, setTheme, signOut, openSettings };
}
describe("profile menu", () => {
  it("offers keyboard theme radios and keeps the menu open", () => {
    const { setTheme } = setup();
    const light = screen.getByRole("menuitemradio", { name: "Light" });
    light.focus(); fireEvent.keyDown(light, { key: "ArrowRight" });
    expect(screen.getByRole("menuitemradio", { name: "Dark" })).toHaveFocus();
    fireEvent.keyDown(screen.getByRole("menuitemradio", { name: "Dark" }), { key: "ArrowLeft" });
    expect(light).toHaveFocus();
    fireEvent.click(light); expect(setTheme).toHaveBeenCalledWith("light");
    expect(screen.getByRole("menu")).toBeInTheDocument();
    fireEvent.keyDown(light, { key: "End" });
    expect(screen.getByRole("menuitem", { name: "Quit Notes" })).toHaveFocus();
  });
  it("closes on Escape and restores the trigger without propagating", () => {
    const { trigger } = setup(); const listener = vi.fn(); document.addEventListener("keydown", listener);
    fireEvent.keyDown(screen.getByRole("menuitem", { name: "Sign in" }), { key: "Escape" });
    expect(screen.queryByRole("menu")).not.toBeInTheDocument(); expect(trigger).toHaveFocus(); expect(listener).not.toHaveBeenCalled();
    document.removeEventListener("keydown", listener);
  });
  it("dismisses on focus leaving and on a primary shortcut", () => {
    const { trigger } = setup(); act(() => screen.getByRole("button", { name: "Outside" }).focus());
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    fireEvent.click(trigger); fireEvent.keyDown(document, { key: "n", ctrlKey: true });
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });
  it("restores the trigger before invoking sign out", () => { const { signOut, trigger } = setup("account"); signOut.mockImplementation(() => expect(trigger).toHaveFocus()); fireEvent.click(screen.getByRole("menuitem", { name: "Sign out" })); expect(signOut).toHaveBeenCalledOnce(); });
});
