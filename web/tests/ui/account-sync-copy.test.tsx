import { render, screen, fireEvent } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AccountView, PendingDevice } from "../../src/ui/AccountView";
import type { AccountService } from "../../src/domain/contracts";

const service = {} as AccountService;
afterEach(() => vi.unstubAllEnvs());

it("explains possible uploads before account entry in the sync test", () => {
  vi.stubEnv("VITE_ECOSYSTEM_SYNC", "1");
  render(<AccountView service={service} onSession={() => {}} />);
  expect(screen.getByText(/After sign-in and device approval, existing and new notes may sync/)).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
  expect(screen.getByText("Your Orbyn account · account sync test.")).toBeVisible();
  expect(screen.getByLabelText("Email")).toBeVisible();
  expect(screen.queryByText(/This beta does not sync/)).not.toBeInTheDocument();
});

it("keeps the normal account warning when test sync is disabled", () => {
  vi.stubEnv("VITE_ECOSYSTEM_SYNC", "0");
  render(<AccountView service={service} onSession={() => {}} />);
  expect(screen.getByText(/This beta does not sync/)).toBeVisible();
  expect(screen.queryByText(/Development sync test/)).not.toBeInTheDocument();
});

it("does not imply pending-device approval has uploaded anything", () => {
  vi.stubEnv("VITE_ECOSYSTEM_SYNC", "1");
  render(<PendingDevice service={service} onSession={() => {}} onSignOut={() => {}} />);
  expect(screen.getByText(/After sign-in and device approval, existing and new notes may sync/)).toBeVisible();
  expect(screen.getByRole("button", { name: "Check approval" })).toBeVisible();
});
