import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { NotesStore } from "../../src/domain/contracts";
import type { WorkspaceControls } from "../../src/workspaces/controls";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(async () => undefined) }));
vi.mock("../../src/desktop/window", () => ({
  isDesktop: () => true,
  connectWindow: async () => ({ isMaximized: async () => false, dispose() {} }),
}));
vi.mock("../../src/desktop/capture", () => ({
  openQuickNote: vi.fn(async () => undefined),
  installQuitGuard: async () => () => {},
  listenHandoff: async () => () => {},
}));
vi.mock("../../src/ui/RichEditor", () => ({ RichEditor: () => null }));
import { LOCAL_LIBRARY_KEY } from "../../src/data/local";
import { DesktopShell } from "../../src/desktop/DesktopShell";
import { Workspace } from "../../src/ui/Workspace";

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("notes.motion", "reduced");
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute("open"); };
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
});
afterEach(() => vi.unstubAllGlobals());

const list = (...names: string[]): WorkspaceControls => ({
  currentId: "open",
  items: names.map((name, index) => ({ id: index ? `other-${index}` : "open", name })),
  switchTo: vi.fn(), create: vi.fn(), rename: vi.fn(),
});
async function openErase(email: string, workspaces?: WorkspaceControls) {
  const erase = vi.fn(async () => {});
  const store = { list: vi.fn(async () => []), create: vi.fn(), update: vi.fn(), trash: vi.fn(), restore: vi.fn(), subscribe: () => () => {}, close: vi.fn(), erase } as unknown as NotesStore;
  render(<DesktopShell><Workspace store={store} session={{ accountId: "open", deviceId: "device", deviceState: "trusted", email }} workspaces={workspaces} onSignOut={vi.fn()} /></DesktopShell>);
  fireEvent.click(await screen.findByRole("button", { name: /^Settings/ }));
  fireEvent.click(await screen.findByRole("button", { name: "Data and export" }));
  fireEvent.click(await screen.findByRole("button", { name: "Erase this workspace" }));
  return { erase, dialog: screen.getByRole("dialog") };
}
const OTHERS = "Your other workspaces and all workspace names stay on this device.";

it("names the open workspace and says the others stay", async () => {
  const { dialog, erase } = await openErase(LOCAL_LIBRARY_KEY, list("Website redesign", "Mobile app"));
  expect(dialog).toHaveAccessibleName("Erase everything in “Website redesign”?");
  expect(dialog).toHaveTextContent("removes this workspace’s notes and Trash");
  expect(within(dialog).getByText(OTHERS)).toBeVisible();
  expect(dialog).not.toHaveTextContent("account");
  const confirm = within(dialog).getByRole("button", { name: "Erase this workspace" });
  expect(confirm).toBeDisabled();
  fireEvent.change(within(dialog).getByLabelText("Type ERASE to confirm"), { target: { value: "ERASE" } });
  fireEvent.click(confirm);
  await waitFor(() => expect(erase).toHaveBeenCalledOnce());
});
it("keeps the account line only when signed in", async () => {
  const { dialog } = await openErase("person@example.test", list("Thesis", "My notes"));
  expect(dialog).toHaveAccessibleName("Erase everything in “Thesis”?");
  expect(dialog).toHaveTextContent("This can’t be undone. Your account stays signed in.");
});
it("does not mention other workspaces when there is one", async () => {
  const { dialog } = await openErase(LOCAL_LIBRARY_KEY, list("My notes"));
  expect(within(dialog).getByText("The workspace name stays on this device.")).toBeVisible();
  expect(dialog).not.toHaveTextContent("other workspaces");
});
it("still warns about other workspaces when the list cannot be read", async () => {
  const { dialog } = await openErase(LOCAL_LIBRARY_KEY);
  expect(dialog).toHaveAccessibleName("Erase everything in this workspace?");
  expect(within(dialog).getByText(OTHERS)).toBeVisible();
});
