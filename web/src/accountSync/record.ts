import { lockVersion, requireOwner } from "../account/session";
import {
  mutateRecord,
  readRecord,
  wrappingSecret,
  type DeviceRecord,
} from "../data/database";
import { DeviceKeys, loadEngine, SyncEngine } from "../data/engine";
import { isLocalSession } from "../data/local";
import { AccountError, type AccountSession } from "../domain/contracts";

/** "account" holds the workspace list and choices; otherwise a workspace ID. */
export type SyncScope = "account" | (string & {});
/** Synced copy and zone keys, apart from the library so that saving a note never rewrites them. */
export type SyncRecord = {
  owner: string;
  scope: SyncScope;
  deviceId: string;
  signingKey: string;
  generation: number;
  snapshot: Uint8Array;
};

export function syncRecordKey(ownerId: string, scope: SyncScope): string {
  return `orbyn-notes:sync:${ownerId}:${scope}`;
}

const unavailable = () =>
  new AccountError(
    "sync_unavailable",
    "Sync isn’t available right now. Your notes were not changed.",
  );
/** The engine's code for a snapshot that is damaged or sealed for other keys. */
const cannotOpen = (error: unknown) =>
  error instanceof Error && error.message.startsWith("open_failed:");

type Unlocked = { keys: DeviceKeys; secret: Uint8Array; guard: () => void };
/** The account's own keys unlock everything here, so no second copy of them is stored. */
async function unlocked<T>(
  owner: AccountSession,
  run: (unlocked: Unlocked) => Promise<T>,
): Promise<T> {
  const version = lockVersion();
  const guard = () => {
    if (lockVersion() !== version)
      throw new AccountError("locked", "Notes was locked during sync.");
    requireOwner(owner.accountId, owner.deviceId);
  };
  guard();
  if (isLocalSession(owner)) throw unavailable();
  await loadEngine();
  const home = await readRecord<DeviceRecord>("devices", owner.email);
  guard();
  if (!home || !isHome(home, owner)) throw unavailable();
  const secret = await wrappingSecret(home.wrapKey);
  let keys: DeviceKeys | undefined;
  try {
    guard();
    keys = DeviceKeys.import(home.sealedKeys, secret);
    const result = await run({ keys, secret, guard });
    guard();
    return result;
  } finally {
    keys?.free();
    secret.fill(0);
  }
}
export function isHome(record: DeviceRecord, owner: AccountSession): boolean {
  return (
    record.accountId === owner.accountId && record.deviceId === owner.deviceId
  );
}

/**
 * Runs against one sync record. `run` must be synchronous: the engine is freed
 * when it returns. A record that can't be opened starts again empty, because the
 * library is the truth and the other copy is in the account.
 */
export function withSync<T>(
  owner: AccountSession,
  scope: SyncScope,
  run: (engine: SyncEngine) => T,
  mode: "read" | "write",
): Promise<T> {
  return unlocked(owner, async ({ keys, secret, guard }) => {
    const key = syncRecordKey(owner.accountId, scope);
    const signingKey = keys.signingKey();
    const open = (record: SyncRecord | undefined): SyncEngine => {
      if (
        record &&
        (record.owner !== owner.accountId || record.scope !== scope)
      )
        throw unavailable();
      if (
        record?.deviceId === owner.deviceId &&
        record.signingKey === signingKey
      )
        try {
          return SyncEngine.restore(keys, record.snapshot, secret, Date.now());
        } catch (error) {
          if (!cannotOpen(error)) throw error;
        }
      return SyncEngine.create(keys, owner.accountId, owner.deviceId);
    };
    let result!: T;
    const apply = (record: SyncRecord | undefined): SyncRecord => {
      guard();
      const engine = open(record);
      try {
        result = run(engine);
        return {
          owner: owner.accountId,
          scope,
          deviceId: owner.deviceId,
          signingKey,
          generation: (record?.generation ?? 0) + 1,
          snapshot: engine.snapshot(secret),
        };
      } finally {
        engine.free();
      }
    };
    if (mode === "write") await mutateRecord<SyncRecord>("devices", key, apply);
    else {
      const engine = open(await readRecord<SyncRecord>("devices", key));
      try {
        guard();
        result = run(engine);
      } finally {
        engine.free();
      }
    }
    return result;
  });
}

/**
 * Runs against the account's own engine, kept with the first library. It is the
 * only one that saw approvals, so it alone decides trust. Never started again:
 * a snapshot that can't be opened here is the person's notes.
 *
 * With `save`, the engine and the record changes it returns are saved in one
 * step. For trust only: a caller that stages records must first check that the
 * library is writable, as `workspaces/catalog.ts` does.
 */
export function withAccountEngine<T>(
  owner: AccountSession,
  run: (engine: SyncEngine) => T,
  save?: (result: T) => Pick<DeviceRecord, "trustCheck">,
): Promise<T> {
  return unlocked(owner, async ({ keys, secret, guard }) => {
    let result!: T;
    const apply = (record: DeviceRecord | undefined): DeviceRecord => {
      guard();
      if (!record || !isHome(record, owner)) throw unavailable();
      const engine = record.snapshot
        ? SyncEngine.restore(keys, record.snapshot, secret, Date.now())
        : SyncEngine.create(keys, owner.accountId, owner.deviceId);
      try {
        result = run(engine);
        return save
          ? {
              ...record,
              ...save(result),
              snapshot: engine.snapshot(secret),
              generation: record.generation + 1,
            }
          : record;
      } finally {
        engine.free();
      }
    };
    if (save) await mutateRecord<DeviceRecord>("devices", owner.email, apply);
    else apply(await readRecord<DeviceRecord>("devices", owner.email));
    return result;
  });
}
