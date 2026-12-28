import { requireOwner } from "../account/session";
import {
  mutateRecord,
  readRecord,
  UNCHANGED_RECORD,
  type DeviceRecord,
  type TrustCheck,
} from "../data/database";
import type { SyncEngine } from "../data/engine";
import type { AccountSession } from "../domain/contracts";
import type { Device } from "../generated/contracts/Device";
import type { DeviceList } from "../generated/contracts/DeviceList";
import { isHome, withAccountEngine } from "./record";

/** The devices the account's own engine vouches for. */
export type Trusted = {
  devices: Device[];
  /** Only those devices, and no removals. Give this to other engines, never the server's list. */
  list: DeviceList;
  /** Sorted, this device included. */
  ids: string[];
};
export class NotTrustedError extends Error {
  constructor() {
    super("This device must be approved again before it can sync.");
    this.name = "NotTrustedError";
  }
}

async function hashOf(text: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(text),
  );
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

async function lastCheck(owner: AccountSession): Promise<TrustCheck | undefined> {
  requireOwner(owner.accountId, owner.deviceId);
  const record = await readRecord<DeviceRecord>("devices", owner.email);
  requireOwner(owner.accountId, owner.deviceId);
  return record &&
    isHome(record, owner) &&
    record.trustCheck?.deviceId === owner.deviceId
    ? record.trustCheck
    : undefined;
}
/** For code that changes the account engine's trust without `verifyAccountDevices`. Call it first. */
export function forgetTrustCheck(owner: AccountSession): Promise<void> {
  return mutateRecord<DeviceRecord>("devices", owner.email, (record) => {
    requireOwner(owner.accountId, owner.deviceId);
    if (!record?.trustCheck) return UNCHANGED_RECORD;
    const { trustCheck: _checked, ...rest } = record;
    return rest;
  });
}

/**
 * Checks `GET /v1/devices` against the approvals this device saw. A removal is
 * saved with the library's engine, so the server can't take it back later.
 */
export async function verifyAccountDevices(
  owner: AccountSession,
  answer: DeviceList,
): Promise<Trusted> {
  const text = JSON.stringify(answer);
  const hash = await hashOf(text);
  const listed = answer.devices.filter(({ state }) => state === "trusted");
  const verify = (engine: SyncEngine) =>
    (JSON.parse(engine.verifyDevices(text)) as string[]).sort();
  // The result and the trust behind it are saved in one step. Separately, a slower window
  // could put back an older answer's result after another one learned of a removal.
  const verifyAndSave = () =>
    withAccountEngine(owner, verify, (ids) => ({
      trustCheck: {
        hash,
        deviceId: owner.deviceId,
        ids,
        complete: listed.every(({ id }) => ids.includes(id)),
      },
    }));
  const last = await lastCheck(owner);
  let ids: string[];
  if (last?.hash !== hash) ids = await verifyAndSave();
  else if (last.complete) ids = last.ids;
  else {
    // Saving rewrites the whole library snapshot, so it is done only for a new result.
    ids = await withAccountEngine(owner, verify);
    if (ids.join() !== last.ids.join()) ids = await verifyAndSave();
  }
  const devices = listed.filter(({ id }) => ids.includes(id));
  if (
    !ids.includes(owner.deviceId) ||
    // Its approvals were lost: it trusts only itself while the account has others.
    (ids.length === 1 && listed.length > 1)
  )
    throw new NotTrustedError();
  return { devices, list: { devices, removals: [] }, ids };
}

/**
 * Tells another engine whom to trust. It can't forget a device again, so every
 * later call to it must be given `trusted.list`.
 */
export function pinTrusted(
  engine: SyncEngine,
  owner: AccountSession,
  trusted: Trusted,
): void {
  for (const { id, signing_key, agreement_key } of trusted.devices)
    if (id !== owner.deviceId) engine.pinDevice(id, signing_key, agreement_key);
}
