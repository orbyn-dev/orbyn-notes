import type { SyncEngine } from "../data/engine";
import type { AccountSession } from "../domain/contracts";
import type { Device } from "../generated/contracts/Device";
import type { DeviceList } from "../generated/contracts/DeviceList";
import { withAccountEngine, withSync } from "./record";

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

const LOCAL_ZONE = "notes-sync-local-v1";
const RECORD = "devices";
const RECORD_TYPE = "notes_sync_devices";
/** The last answer checked. `ids` is reused only while every listed device was trusted. */
type Checked = { hash: string; ids: string[]; complete: boolean };

function readChecked(engine: SyncEngine): Checked | null {
  const raw = engine.record(LOCAL_ZONE, RECORD);
  return raw
    ? ((JSON.parse(raw).fields?.checked?.value as Checked | null) ?? null)
    : null;
}
function saveChecked(engine: SyncEngine, value: Checked | null): void {
  engine.createZoneKey(LOCAL_ZONE);
  engine.stage(
    LOCAL_ZONE,
    RECORD_TYPE,
    RECORD,
    JSON.stringify({
      checked: { value, stamp: JSON.parse(engine.tick(Date.now())) },
    }),
  );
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
  const last = await withSync(owner, "account", readChecked, "read");
  const known = last?.hash === hash;
  let ids = last?.ids ?? [];
  if (!known || !last.complete) {
    // Cleared first: if Notes closes after the next save, an older answer must be checked again.
    if (last && !known)
      await withSync(owner, "account", (e) => saveChecked(e, null), "write");
    // Saving rewrites the whole library snapshot, so an answer seen before is only read.
    ids = await withAccountEngine(
      owner,
      (engine) => (JSON.parse(engine.verifyDevices(text)) as string[]).sort(),
      known ? "read" : "write",
    );
    if (!known)
      await withSync(
        owner,
        "account",
        (engine) =>
          saveChecked(engine, {
            hash,
            ids,
            complete: listed.every(({ id }) => ids.includes(id)),
          }),
        "write",
      );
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
