import { lock } from "../../src/account/session";
import { useLayoutEffect, useState } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { DesktopProfile } from "../../src/desktop/DesktopShell";
import { SwitchBlocked, type WorkspaceControls } from "../../src/workspaces/controls";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(async () => undefined) }));
vi.mock("../../src/desktop/window", () => ({
  isDesktop: () => true,
  connectWindow: async () => ({ isMaximized: async () => false, dispose() {} }),
}));
vi.mock("../../src/desktop/capture", () => ({
  openQuickNote: vi.fn(async () => undefined),
  installQuitGuard: async () => () => {},
}));
import { DesktopShell, useDesktop } from "../../src/desktop/DesktopShell";

const START = [
  { id: "a", name: "Website redesign" },
  { id: "b", name: "Mobile app" },
];
class WorkspaceError extends Error {
  override name = "WorkspaceError";
}
const actions = {
  switchTo: vi.fn<(id: string) => Promise<void>>(),
  create: vi.fn<(name: string) => Promise<void>>(),
  rename: vi.fn<(name: string) => Promise<void>>(),
};
/** Publishes the chrome again under a new key after a switch, as Notes does. */
function Notes({ list }: { list: WorkspaceControls | null | undefined }) {
  const desktop = useDesktop();
  useLayoutEffect(() => {
    const profile: DesktopProfile = {
      kind: "local", label: "No account", initial: "N", status: "Beta", theme: "system",
      setTheme: vi.fn(), signOut: vi.fn(), workspaces: list,
    };
    desktop?.setChrome({ area: "notes", studyDue: null, openArea: vi.fn(), profile, title: "All notes", canBack: false, canForward: false, back: vi.fn(), forward: vi.fn(), openSettings: vi.fn(), newNote: vi.fn() });
    return () => desktop?.setChrome(null);
  }, [desktop?.setChrome, list]);
  return <button>Notes content</button>;
}
function Harness({ mode = "list" }: { mode?: "list" | "loading" | "none" }) {
  const [current, setCurrent] = useState("a");
  const [items, setItems] = useState(START);
  const list: WorkspaceControls = {
    currentId: current,
    items,
    switchTo: async (id) => { await actions.switchTo(id); setCurrent(id); },
    create: async (name) => {
      await actions.create(name);
      const entry = { id: "c", name };
      setItems((rows) => [...rows, entry]);
      return entry;
    },
    rename: async (id, name) => {
      await actions.rename(name);
      setItems((rows) => rows.map((row) => (row.id === id ? { id, name } : row)));
    },
  };
  const [shown, setShown] = useState(list);
  if (shown.currentId !== current || shown.items !== items) setShown(list);
  return <DesktopShell><Notes key={current} list={mode === "list" ? shown : mode === "loading" ? null : undefined} /></DesktopShell>;
}
const trigger = (name = "Website redesign") =>
  screen.getByRole("button", { name: `${name}, workspace and profile menu` });
const row = (name: string) => screen.getByRole("menuitemradio", { name: new RegExp(`^${name}`) });
async function openMenu() {
  render(<Harness />);
  fireEvent.click(await screen.findByRole("button", { name: /workspace and profile menu/ }));
}
const typeName = (value: string) => {
  const input = screen.getByRole("textbox");
  fireEvent.change(input, { target: { value } });
  fireEvent.submit(input.closest("form")!);
};
beforeEach(() => {
  for (const action of Object.values(actions)) action.mockReset().mockResolvedValue(undefined);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it("lists workspaces with the open one checked and focused", async () => {
  await openMenu();
  const group = screen.getByRole("group", { name: "Workspaces" });
  expect(within(group).getAllByRole("menuitemradio").map((item) => item.getAttribute("aria-checked"))).toEqual(["true", "false"]);
  expect(row("Website redesign")).toHaveFocus();
  expect(screen.getByText("No account")).toBeVisible();
});
it("hides the profile button until the list is read and falls back without one", async () => {
  const view = render(<Harness mode="loading" />);
  await screen.findByText("Notes content");
  expect(screen.queryByRole("button", { name: /profile menu/i })).toBeNull();
  view.rerender(<Harness mode="none" />);
  fireEvent.click(screen.getByRole("button", { name: "Profile menu" }));
  expect(screen.queryByText("Workspaces")).toBeNull();
  expect(screen.getByRole("menuitem", { name: "Sign in" })).toHaveFocus();
});
it("moves through rows, the pencil and the items below with the keyboard", async () => {
  await openMenu();
  const press = (key: string) => fireEvent.keyDown(document.activeElement!, { key });
  press("ArrowDown");
  expect(screen.getByRole("menuitem", { name: "Rename Website redesign" })).toHaveFocus();
  press("ArrowDown");
  expect(row("Mobile app")).toHaveFocus();
  press("ArrowRight");
  expect(row("Mobile app")).toHaveFocus();
  press("ArrowDown");
  expect(screen.getByRole("menuitem", { name: "New workspace" })).toHaveFocus();
  press("Home");
  expect(row("Website redesign")).toHaveFocus();
});
it("switches, closes, returns focus and announces the workspace", async () => {
  await openMenu();
  await act(async () => fireEvent.click(row("Mobile app")));
  expect(actions.switchTo).toHaveBeenCalledWith("b");
  expect(screen.queryByRole("menu")).toBeNull();
  expect(trigger("Mobile app")).toHaveFocus();
  expect(screen.getByText("Switched to Mobile app")).toHaveAttribute("role", "status");
  act(() => lock(false));
  expect(screen.queryByText(/^Switched to/)).toBeNull();
});
it("closes without switching when the open workspace is chosen", async () => {
  await openMenu();
  fireEvent.click(row("Website redesign"));
  expect(actions.switchTo).not.toHaveBeenCalled();
  expect(screen.queryByRole("menu")).toBeNull();
  expect(trigger()).toHaveFocus();
});
it("shows Opening only when a switch is slow, and ignores a second one", async () => {
  await openMenu();
  vi.useFakeTimers();
  let finish = () => {};
  actions.switchTo.mockReturnValue(new Promise((resolve) => (finish = resolve)));
  fireEvent.click(row("Mobile app"));
  act(() => { vi.advanceTimersByTime(399); });
  expect(screen.queryByText("Opening…")).toBeNull();
  act(() => { vi.advanceTimersByTime(1); });
  expect(screen.getByText("Opening…")).toBeVisible();
  expect(screen.getByRole("group", { name: "Workspaces" })).toHaveAttribute("aria-busy", "true");
  fireEvent.click(row("Mobile app"));
  fireEvent.click(screen.getByRole("menuitem", { name: "New workspace" }));
  expect(actions.switchTo).toHaveBeenCalledOnce();
  expect(screen.queryByRole("textbox")).toBeNull();
  await act(async () => finish());
  expect(trigger("Mobile app")).toHaveFocus();
});
it.each([
  [new Error("damaged"), "Couldn’t open Mobile app. You’re still in Website redesign.", false],
  [new SwitchBlocked("Finish or discard your unsaved changes before leaving."), "Finish or discard your unsaved changes before leaving.", true],
])("keeps the menu open after %s", async (failure, message, blocked) => {
  await openMenu();
  actions.switchTo.mockRejectedValue(failure);
  await act(async () => fireEvent.click(row("Mobile app")));
  const alert = screen.getByRole("alert");
  expect(alert).toHaveTextContent(message);
  expect(alert.classList.contains("blocked")).toBe(blocked);
  expect(trigger()).toBeVisible();
  expect(screen.queryByText(/^Switched to/)).toBeNull();
});
it("reports a failed switch after the menu was closed", async () => {
  await openMenu();
  let fail = (_error: Error) => {};
  actions.switchTo.mockReturnValue(new Promise((_, reject) => (fail = reject)));
  fireEvent.click(row("Mobile app"));
  fireEvent.keyDown(document.activeElement!, { key: "Escape" });
  await act(async () => fail(new Error("damaged")));
  expect(screen.getByText(/Couldn’t open Mobile app/)).toBeVisible();
  act(() => lock(false));
  expect(screen.queryByText(/Couldn’t open Mobile app/)).toBeNull();
});
it("creates a workspace and opens it", async () => {
  await openMenu();
  fireEvent.click(screen.getByRole("menuitem", { name: "New workspace" }));
  expect(screen.getByLabelText("Workspace name")).toHaveFocus();
  await act(async () => typeName("Thesis"));
  expect(actions.create).toHaveBeenCalledWith("Thesis");
  expect(actions.switchTo).toHaveBeenCalledWith("c");
  await waitFor(() => expect(trigger("Thesis")).toHaveFocus());
});
it("keeps what was typed when a name is refused", async () => {
  await openMenu();
  fireEvent.click(screen.getByRole("menuitem", { name: "New workspace" }));
  actions.create.mockRejectedValue(new WorkspaceError("That name is already used."));
  await act(async () => typeName("mobile app"));
  const input = screen.getByRole("textbox");
  expect(input).toHaveValue("mobile app");
  expect(input).toHaveAccessibleDescription("That name is already used.");
  expect(input).toHaveFocus();
  expect(actions.switchTo).not.toHaveBeenCalled();
  actions.create.mockRejectedValue(new Error("QuotaExceeded"));
  await act(async () => typeName("Other"));
  expect(screen.getByRole("alert")).toHaveTextContent("Workspaces can’t be changed right now.");
});
it("keeps a new workspace in the list when it cannot be opened yet", async () => {
  await openMenu();
  fireEvent.click(screen.getByRole("menuitem", { name: "New workspace" }));
  actions.switchTo.mockRejectedValue(new SwitchBlocked("Close Quick note before changing workspace."));
  await act(async () => typeName("Thesis"));
  expect(row("Thesis")).toBeVisible();
  expect(screen.getByRole("alert")).toHaveTextContent("Close Quick note before changing workspace.");
  expect(screen.queryByRole("textbox")).toBeNull();
});
it("renames in place and returns to the pencil", async () => {
  await openMenu();
  fireEvent.click(screen.getByRole("menuitem", { name: "Rename Website redesign" }));
  const input = screen.getByLabelText<HTMLInputElement>("Rename workspace");
  expect(input.selectionEnd).toBe("Website redesign".length);
  await act(async () => typeName("Website"));
  expect(screen.getByRole("menuitem", { name: "Rename Website" })).toHaveFocus();
  expect(trigger("Website")).toBeVisible();
});
it("closes the name field before the menu, and leaves its keys alone", async () => {
  await openMenu();
  fireEvent.click(screen.getByRole("menuitem", { name: "New workspace" }));
  const input = screen.getByRole("textbox");
  for (const key of ["Home", "End", "ArrowUp"]) expect(fireEvent.keyDown(input, { key })).toBe(true);
  expect(input).toHaveFocus();
  fireEvent.keyDown(input, { key: "Escape", isComposing: true });
  expect(input).toBeInTheDocument();
  fireEvent.keyDown(input, { key: "Escape" });
  expect(screen.getByRole("menuitem", { name: "New workspace" })).toHaveFocus();
  fireEvent.keyDown(document.activeElement!, { key: "Escape" });
  expect(screen.queryByRole("menu")).toBeNull();
});
it("ignores a delayed switch failure after lock", async () => {
  await openMenu();
  let fail = (_error: Error) => {};
  actions.switchTo.mockReturnValue(new Promise((_, reject) => (fail = reject)));
  fireEvent.click(row("Mobile app"));
  fireEvent.keyDown(document.activeElement!, { key: "Escape" });
  act(() => lock(false));
  await act(async () => fail(new Error("damaged")));
  expect(screen.queryByText(/Couldn’t open Mobile app/)).toBeNull();
});
