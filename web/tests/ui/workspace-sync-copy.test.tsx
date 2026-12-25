import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { NotesStore } from "../../src/domain/contracts";
import { LOCAL_LIBRARY_KEY } from "../../src/data/local";
import { Workspace } from "../../src/ui/Workspace";
import { SettingsView } from "../../src/ui/SettingsView";

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute("open"); };
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

async function open(accountSyncTest: boolean, email = "fixture@example.invalid", extra = false) {
  const store = { list: vi.fn().mockResolvedValue([]), subscribe: () => () => {}, erase: vi.fn() } as unknown as NotesStore;
  render(<Workspace store={store} accountSyncTest={accountSyncTest}
    owner={extra ? { accountId: "owner", deviceId: "device", email, deviceState: "trusted" } : undefined}
    session={{ accountId: "a", deviceId: "d", email, deviceState: "trusted" }} onSignOut={vi.fn()} />);
  fireEvent.click(await screen.findByRole("button", { name: "Settings" }));
  return { store, settings: screen.getByRole("dialog", { name: "Settings" }) };
}

it("keeps test guidance before any controller or upload result exists", async () => {
  const { settings, store } = await open(true);
  fireEvent.click(within(settings).getByRole("button", { name: "Sync" }));
  expect(await within(settings).findByText("Account sync test")).toBeVisible();
  expect(within(settings).getByText(/Notes and Planner task links can sync/)).toHaveTextContent("This sync test is not a backup.");
  expect(within(settings).queryByText(/Notes stay on this device in this beta/)).not.toBeInTheDocument();
  fireEvent.click(within(settings).getByRole("button", { name: "Data and export" }));
  expect(await within(settings).findByText(/Journal, Study, Clips, pins and version history stay local/)).toBeVisible();
  fireEvent.click(within(settings).getByRole("button", { name: "General" }));
  fireEvent.click(await within(settings).findByRole("button", { name: "Sign out" }));
  const signOut = screen.getByRole("dialog", { name: "Sign out of Notes?" });
  expect(within(signOut).getByText(/Copies already uploaded remain with your account/)).toBeVisible();
  expect(within(signOut).queryByText(/not backed up or synced/)).not.toBeInTheDocument();
  expect(store.erase).not.toHaveBeenCalled();
});

it("retains truthful guidance when offline in the account test", async () => {
  vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(false);
  await open(true);
  expect(screen.getAllByText(/Account sync is unavailable while offline/).length).toBeGreaterThan(0);
  expect(screen.queryByText(/This beta does not sync/)).not.toBeInTheDocument();
});

it.each([false, true])("does not enroll or describe a local workspace as test sync (prop=%s)", async (mode) => {
  const { settings } = await open(mode, LOCAL_LIBRARY_KEY);
  fireEvent.click(within(settings).getByRole("button", { name: "Sync Planned" }));
  expect(await within(settings).findByText("Notes stay on this device in this beta.")).toBeVisible();
  expect(within(settings).queryByText("Account sync test")).not.toBeInTheDocument();
});

it("preserves normal account Settings when the provider gate is disabled", async () => {
  const normal = await open(false);
  fireEvent.click(within(normal.settings).getByRole("button", { name: "Sync Planned" }));
  expect(await within(normal.settings).findByText("Notes stay on this device in this beta.")).toBeVisible();
});

it("keeps sample settings Planned even if given a test capability", async () => {
  render(<SettingsView sampleWorkspace accountSyncTest email="sample@example.invalid"
    preferences={{ theme: "light", motion: "reduced", setTheme: vi.fn(), setMotion: vi.fn() }}
    onDone={vi.fn()} onSignOut={vi.fn()} onExport={vi.fn()} onErase={vi.fn()} />);
  fireEvent.click(screen.getByRole("button", { name: "Sync Planned" }));
  expect(await screen.findByText(/Sample changes last until you leave or reload/)).toBeVisible();
  expect(screen.queryByText("Account sync test")).not.toBeInTheDocument();
});


it("keeps extra workspace sign-out guidance local even with test capability", async () => {
  const { settings } = await open(true, "fixture@example.invalid", true);
  fireEvent.click(await within(settings).findByRole("button", { name: "Sign out" }));
  const signOut = screen.getByRole("dialog", { name: "Sign out of Notes?" });
  expect(within(signOut).getByText(/not backed up or synced/)).toBeVisible();
  expect(within(signOut).queryByText(/Signing out pauses account sync/)).not.toBeInTheDocument();
});
