import type { AccountIdentity, AccountSession } from "../domain/contracts";
import { AccountError } from "../domain/contracts";
let active: AccountSession | null = null;
let version = 0;
let locking = false;
// Extra workspaces the active session opened: workspace ID to its device ID.
const admitted = new Map<string, string>();
const listeners = new Set<() => void>();
const completedListeners = new Set<() => void>();
const channel =
  typeof BroadcastChannel === "undefined"
    ? null
    : new BroadcastChannel("orbyn-notes-lock-v1");
channel?.addEventListener("message", (event) => {
  const message = event.data;
  if (
    message?.type === "lock" ||
    (message?.type === "account" &&
      (!active ||
        active.accountId !== message.accountId ||
        active.deviceId !== message.deviceId))
  )
    lock(false);
});
export function session(): AccountSession | null {
  return active ? { ...active } : null;
}
export function establish(value: AccountSession): void {
  if (locking)
    throw new AccountError("logout_pending", "Wait for sign-out to finish.");
  lock(false);
  active = { ...value };
  // Same-account windows may edit together; switching accounts locks other windows.
  channel?.postMessage({
    type: "account",
    accountId: value.accountId,
    deviceId: value.deviceId,
  });
}
export function lockVersion(): number {
  return version;
}
export function lock(broadcast = true): void {
  version++;
  active = null;
  admitted.clear();
  for (const listener of listeners) listener();
  if (!locking) {
    for (const listener of completedListeners) listener();
    if (broadcast) channel?.postMessage({ type: "lock" });
  }
}
// Internal invalidation is immediate. Public completion waits for durable grant removal.
export function beginLock(): void {
  locking = true;
  lock(false);
}
export function completeLock(): void {
  locking = false;
  lock();
}
export function cancelLock(): void {
  locking = false;
}
export function isLocking(): boolean {
  return locking;
}
export function onCompletedLock(listener: () => void): () => void {
  completedListeners.add(listener);
  return () => completedListeners.delete(listener);
}
export function onLock(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
/** Lets the active trusted owner use one extra workspace until the next lock. */
export function admitWorkspace(
  owner: AccountIdentity,
  workspace: AccountIdentity,
): void {
  if (
    active?.accountId !== owner.accountId ||
    active.deviceId !== owner.deviceId ||
    active.deviceState !== "trusted"
  )
    throw new AccountError("locked", "Open Notes again to use this workspace.");
  if (workspace.accountId !== owner.accountId)
    admitted.set(workspace.accountId, workspace.deviceId);
}
/** For account sync, which extra workspaces must never use. */
export function requireOwner(accountId: string, deviceId: string): void {
  requireSession(accountId, deviceId);
  if (active?.accountId !== accountId)
    throw new AccountError("locked", "This workspace does not sync.");
}
export function requireSession(accountId: string, deviceId: string): void {
  if (
    active?.deviceState !== "trusted" ||
    !(
      (active.accountId === accountId && active.deviceId === deviceId) ||
      admitted.get(accountId) === deviceId
    )
  )
    throw new AccountError(
      "locked",
      "Sign in to unlock this browser’s library.",
    );
}
