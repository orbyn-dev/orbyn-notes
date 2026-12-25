import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import type { AccountSession } from "../../src/domain/contracts";
import type { WorkspaceControls } from "../../src/workspaces/controls";

const fixture = vi.hoisted(() => ({
  desktop: true,
  quick: false,
  events: [] as string[],
  fail: new Set<string>(),
  quickOpen: false,
  gate: null as Promise<void> | null,
  onLock: () => {},
  props: null as unknown,
  mounts: 0,
  scope: vi.fn(async (_account: string | null, _device: string | null) => {}),
  released: vi.fn(async () => {}),
  revoke: vi.fn(),
  created: [] as { id: string; name: string }[],
  listFails: false,
}));
const owner: AccountSession = {
  accountId: "first",
  deviceId: "device",
  email: "test@example.test",
  deviceState: "trusted",
};
const KEY = "orbyn-notes.workspace.first";
vi.mock("../../src/account", () => {
  const service = {
    current: async () => owner,
    close: () => {},
  };
  return {
    createAccountService: () => service,
    subscribeLock: (listener: () => void) => {
      fixture.onLock = listener;
      return () => {};
    },
  };
});
vi.mock("../../src/data", () => ({
  openNotesStore: async (session: AccountSession) => {
    if (fixture.gate) await fixture.gate;
    if (fixture.fail.has(session.accountId)) throw new Error("damaged");
    fixture.events.push(`open ${session.accountId}`);
    return {
      library: {},
      close: () => fixture.events.push(`close ${session.accountId}`),
    };
  },
}));
vi.mock("../../src/data/local", async (original) => ({
  ...(await original<typeof import("../../src/data/local")>()),
  openLocalSession: async () => owner,
}));
vi.mock("../../src/workspaces/catalog", () => ({
  listWorkspaces: async () => {
    if (fixture.listFails) throw new Error("unreadable");
    return [
      { id: "first", name: "My notes" },
      { id: "second", name: "Work" },
      ...fixture.created,
    ];
  },
  createWorkspace: async (_owner: AccountSession, name: string) => {
    const entry = { id: "third", name };
    fixture.created.push(entry);
    return entry;
  },
  renameWorkspace: async () => {},
  openWorkspace: async (_owner: AccountSession, id: string) => {
    if (id === "gone") throw new Error("missing");
    return {
      accountId: id,
      deviceId: `device-${id}`,
      email: `key-${id}`,
      deviceState: "trusted",
    };
  },
}));
vi.mock("../../src/desktop/window", () => ({
  isDesktop: () => fixture.desktop,
}));
vi.mock("../../src/desktop/DesktopShell", () => ({
  DesktopShell: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("../../src/desktop/capture", () => ({
  isQuickWindow: () => fixture.quick,
  setCaptureScope: fixture.scope,
  requireQuickClosed: async () => {
    if (fixture.quickOpen) throw new Error("Close Quick note first.");
    return fixture.released;
  },
}));
vi.mock("../../src/links/useIncomingNoteLink", () => ({
  useIncomingNoteLink: () => ({
    state: null,
    revoke: fixture.revoke,
    register: () => {},
    hasPending: false,
  }),
}));
vi.mock("../../src/sync/Provider", () => ({
  EcosystemProvider: ({ children }: { children: ReactNode }) => (
    <div data-testid="sync">{children}</div>
  ),
}));
vi.mock("../../src/ui/Workspace", async () => {
  const { useEffect } = await import("react");
  return {
    Workspace: (props: { session: AccountSession }) => {
      fixture.props = props;
      useEffect(() => {
        fixture.mounts++;
      }, []);
      return <p>Open: {props.session.accountId}</p>;
    },
  };
});
vi.mock("../../src/ui/QuickNoteWindow", () => ({
  QuickNoteWindow: () => <p>Quick note ready</p>,
  QuickNoteLocked: () => <p>Quick note locked</p>,
}));
import { App } from "../../src/App";
import { lock } from "../../src/account/session";
import { protectOperations, registerCloseGuard } from "../../src/desktop/closeGuard";

const props = () =>
  fixture.props as {
    session: AccountSession;
    owner: AccountSession;
    workspaces?: WorkspaceControls;
  };
async function start(id = "first") {
  render(<App />);
  await screen.findByText(`Open: ${id}`);
  await waitFor(() => expect(props().workspaces).toBeTruthy());
  return props().workspaces!;
}
beforeEach(() => {
  localStorage.clear();
  Object.assign(fixture, {
    desktop: true,
    quick: false,
    quickOpen: false,
    gate: null,
    props: null,
    mounts: 0,
    events: [],
    created: [],
    listFails: false,
  });
  fixture.fail.clear();
  vi.clearAllMocks();
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }));
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("starts in the first workspace and lists the others", async () => {
  const controls = await start();
  expect(controls.currentId).toBe("first");
  expect(controls.items.map((row) => row.name)).toEqual(["My notes", "Work"]);
  expect(props().session).toBe(owner);
});
it("reopens the last workspace and still knows its owner", async () => {
  localStorage.setItem(KEY, "second");
  await start("second");
  expect(props().owner).toBe(owner);
  expect(fixture.events).toEqual(["open second"]);
  expect(fixture.scope).toHaveBeenLastCalledWith("second", "device-second");
});
it.each(["gone", "second"])(
  "falls back to the first workspace when %s cannot open",
  async (id) => {
    localStorage.setItem(KEY, id);
    fixture.fail.add("second");
    await start();
    expect(localStorage.getItem(KEY)).toBeNull();
  },
);
it("falls back even when storage is full", async () => {
  localStorage.setItem(KEY, "gone");
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new Error("full");
  });
  await start();
  expect(localStorage.getItem(KEY)).toBeNull();
});
it("opens nothing when Quick note would still use the other workspace", async () => {
  localStorage.setItem(KEY, "gone");
  vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => {
    throw new Error("denied");
  });
  render(<App />);
  await screen.findByRole("heading", { name: "Notes can’t open yet" });
  expect(fixture.events).toEqual(["open first", "close first"]);
});
it("keeps the browser on its one library", async () => {
  fixture.desktop = false;
  localStorage.setItem(KEY, "second");
  render(<App />);
  await screen.findByText("Open: first");
  expect(props().workspaces).toBeUndefined();
});
it("opens the new workspace before closing the old one, then remounts", async () => {
  const controls = await start();
  await act(() => controls.switchTo("second"));
  expect(screen.getByText("Open: second")).toBeVisible();
  expect(fixture.events).toEqual(["open first", "open second", "close first"]);
  expect(fixture.mounts).toBe(2);
  expect(localStorage.getItem(KEY)).toBe("second");
  expect(fixture.revoke).toHaveBeenCalled();
  expect(fixture.released).toHaveBeenCalledOnce();
  cleanup();
  expect(fixture.events).toContain("close second");
});
it("creates a workspace that can then be opened", async () => {
  const controls = await start();
  await act(async () => {
    expect(await controls.create("Client")).toEqual({ id: "third", name: "Client" });
  });
  expect(screen.getByText("Open: first")).toBeVisible();
  await act(() => props().workspaces!.switchTo("third"));
  expect(screen.getByText("Open: third")).toBeVisible();
  expect(props().workspaces!.items.map((row) => row.name)).toContain("Client");
});
it("keeps a saved name when the list cannot be read again", async () => {
  const controls = await start();
  fixture.listFails = true;
  await act(async () => {
    await controls.create("Client");
  });
  expect(props().workspaces!.items.at(-1)).toEqual({ id: "third", name: "Client" });
  await act(() => props().workspaces!.rename("second", " Office "));
  expect(props().workspaces!.items[1]).toEqual({ id: "second", name: "Office" });
});
async function staysPut(controls: WorkspaceControls, message: string) {
  await act(() =>
    expect(controls.switchTo("second")).rejects.toThrow(message),
  );
  expect(screen.getByText("Open: first")).toBeVisible();
  expect(fixture.events).not.toContain("close first");
  expect(localStorage.getItem(KEY)).toBeNull();
}
it("stays put when the new workspace cannot open", async () => {
  const controls = await start();
  fixture.fail.add("second");
  await staysPut(controls, "damaged");
  expect(fixture.released).toHaveBeenCalledOnce();
});
it("stays put while Quick note is open", async () => {
  const controls = await start();
  fixture.quickOpen = true;
  await staysPut(controls, "Close Quick note before changing workspace.");
});
it("stays put when the choice cannot be remembered", async () => {
  const controls = await start();
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new Error("denied");
  });
  await staysPut(controls, "couldn’t be changed");
  expect(fixture.events).toContain("close second");
});
it("stays put while a save is still running", async () => {
  const controls = await start();
  let finish = () => {};
  const store = protectOperations(
    { save: () => new Promise<void>((resolve) => (finish = resolve)) },
    ["save"],
  );
  const saving = store.save();
  await staysPut(controls, "still working");
  finish();
  await saving;
});
it("stays put while a draft is unsaved", async () => {
  const controls = await start();
  const release = registerCloseGuard(() => false);
  await staysPut(controls, "unsaved changes");
  release();
});
it("opens nothing when Notes locks during a switch", async () => {
  const controls = await start();
  let open = () => {};
  fixture.gate = new Promise((resolve) => (open = resolve));
  await act(async () => {
    const switching = controls.switchTo("second");
    const outcome = expect(switching).rejects.toThrow("locked");
    lock();
    fixture.onLock();
    open();
    await outcome;
  });
  expect(screen.queryByText(/^Open:/)).toBeNull();
  expect(fixture.events).toContain("close first");
  expect(fixture.events).toContain("close second");
  expect(localStorage.getItem(KEY)).toBeNull();
});
it("runs the sync test only in the first workspace", async () => {
  vi.stubEnv("VITE_ECOSYSTEM_SYNC", "1");
  const controls = await start();
  expect(screen.getByTestId("sync")).toBeVisible();
  expect(fixture.props).toMatchObject({ accountSyncTest: true });
  await act(() => controls.switchTo("second"));
  expect(screen.queryByTestId("sync")).toBeNull();
  expect(fixture.props).toMatchObject({ accountSyncTest: false });
});
it("opens Quick note in the last workspace and never in another one", async () => {
  fixture.quick = true;
  localStorage.setItem(KEY, "second");
  render(<App />);
  await screen.findByText("Quick note ready");
  expect(fixture.events).toEqual(["open second"]);
  cleanup();
  fixture.events.length = 0;
  fixture.fail.add("second");
  render(<App />);
  await screen.findByText("Quick note locked");
  expect(fixture.events).toEqual([]);
  expect(localStorage.getItem(KEY)).toBe("second");
});
it.each([
  [true, "Local workspaces are closed", "Open local workspaces"],
  [false, "Local workspace is closed", "Open local workspace"],
])("names what a lock closed when desktop is %s", async (desktop, title, action) => {
  fixture.desktop = desktop;
  localStorage.setItem("orbyn-notes.local-only", "1");
  render(<App />);
  await screen.findByText("Open: first");
  act(() => fixture.onLock());
  expect(screen.getByRole("heading", { name: title })).toBeVisible();
  expect(screen.getByRole("button", { name: action })).toBeVisible();
});
it("keeps Quick note locked when it cannot read the workspace choice", async () => {
  fixture.quick = true;
  localStorage.setItem(KEY, "second");
  const read = Storage.prototype.getItem;
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(function (this: Storage, key) {
    if (key === KEY) throw new Error("denied");
    return read.call(this, key);
  });
  render(<App />);
  await screen.findByText("Quick note locked");
  expect(fixture.events).toEqual([]);
});
