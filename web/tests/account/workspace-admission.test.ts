import { beforeEach, expect, it } from "vitest";
import {
  admitWorkspace,
  establish,
  lock,
  requireOwner,
  requireSession,
} from "../../src/account/session";
const session = (n: number) => ({
  accountId: `${n}1111111-1111-4111-8111-111111111111`,
  deviceId: `${n}2222222-2222-4222-8222-222222222222`,
  email: `person${n}@example.test`,
  deviceState: "trusted" as const,
});
const owner = session(1),
  workspace = session(2),
  other = session(3);
const use = () => requireSession(workspace.accountId, workspace.deviceId);
beforeEach(() => lock());

it("accepts only the admitted workspace and device, beside the owner", () => {
  establish(owner);
  expect(use).toThrow();
  admitWorkspace(owner, workspace);
  expect(use).not.toThrow();
  expect(() => requireSession(workspace.accountId, owner.deviceId)).toThrow();
  expect(() => requireSession(owner.accountId, workspace.deviceId)).toThrow();
  expect(() => requireSession(owner.accountId, owner.deviceId)).not.toThrow();
});
it("keeps an admitted workspace out of account sync", () => {
  establish(owner);
  admitWorkspace(owner, workspace);
  expect(() => requireOwner(workspace.accountId, workspace.deviceId)).toThrow(
    expect.objectContaining({ code: "locked" }),
  );
  expect(() => requireOwner(owner.accountId, owner.deviceId)).not.toThrow();
  lock();
  expect(() => requireOwner(owner.accountId, owner.deviceId)).toThrow();
});
it("revokes admission on lock, even when the same owner returns", () => {
  establish(owner);
  admitWorkspace(owner, workspace);
  lock();
  expect(use).toThrow();
  establish(owner);
  expect(use).toThrow();
});
it("revokes admission when another account takes over", () => {
  establish(owner);
  admitWorkspace(owner, workspace);
  establish(other);
  expect(use).toThrow();
});
it("admits nothing without the active trusted owner", () => {
  const admit = () => admitWorkspace(owner, workspace);
  expect(admit).toThrow(expect.objectContaining({ code: "locked" }));
  establish(other);
  expect(admit).toThrow(expect.objectContaining({ code: "locked" }));
  establish({ ...owner, deviceState: "pending" });
  expect(admit).toThrow(expect.objectContaining({ code: "locked" }));
  expect(use).toThrow();
});
