import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
const fixture = vi.hoisted(() => ({
  original: { library: {}, close: () => {} },
  sync: null as unknown,
  workspace: null as unknown,
  copyMode: false,
}));
vi.mock("../../src/account", () => ({
  createAccountService: () => ({
    current: async () => ({
      accountId: "a",
      deviceId: "d",
      email: "test@example.test",
      deviceState: "trusted",
    }),
    close: () => {},
  }),
  subscribeLock: () => () => {},
}));
vi.mock("../../src/data", () => ({
  openNotesStore: async () => fixture.original,
}));
vi.mock("../../src/data/local", () => ({
  localModeSelected: () => false,
  selectLocalMode: () => {},
}));
vi.mock("../../src/desktop/window", () => ({ isDesktop: () => true }));
vi.mock("../../src/desktop/DesktopShell", () => ({
  DesktopShell: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("../../src/desktop/capture", () => ({
  isQuickWindow: () => false,
  setCaptureScope: async () => {},
}));
vi.mock("../../src/links/useIncomingNoteLink", () => ({
  useIncomingNoteLink: () => ({
    state: null,
    revoke: () => {},
    register: () => {},
    hasPending: false,
  }),
}));
vi.mock("../../src/sync/Provider", () => ({
  EcosystemProvider: ({
    store,
    children,
  }: {
    store: unknown;
    children: ReactNode;
  }) => {
    fixture.sync = store;
    return children;
  },
}));
vi.mock("../../src/ui/Workspace", () => ({
  Workspace: ({ store, accountSyncTest }: { store: unknown; accountSyncTest: boolean }) => {
    fixture.workspace = store;
    fixture.copyMode = accountSyncTest;
    return <p>Desktop workspace opened</p>;
  },
}));
import { App } from "../../src/App";
beforeEach(() => { fixture.sync = null; fixture.workspace = null; fixture.copyMode = false; });
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
it("keeps the registered store identity for sync while tracking desktop workspace operations", async () => {
  vi.stubEnv("VITE_ECOSYSTEM_SYNC", "1");
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }));
  render(<App />);
  expect(await screen.findByText("Desktop workspace opened")).toBeVisible();
  expect(fixture.sync).toBe(fixture.original);
  expect(fixture.workspace).not.toBe(fixture.original);
  expect(fixture.copyMode).toBe(true);
});

it("does not advertise test sync when the provider gate is disabled", async () => {
  vi.stubEnv("VITE_ECOSYSTEM_SYNC", "0");
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  render(<App />);
  expect(await screen.findByText("Desktop workspace opened")).toBeVisible();
  expect(fixture.sync).toBeNull();
  expect(fixture.copyMode).toBe(false);
});
