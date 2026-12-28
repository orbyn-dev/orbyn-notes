import { stageChecked } from "../data/stage";
import { admitWorkspace, lockVersion, requireSession } from "../account/session";
import {
  mutateRecord,
  newWrappingKey,
  readRecord,
  wrappingSecret,
  type DeviceRecord,
} from "../data/database";
import { DeviceKeys, loadEngine, SyncEngine } from "../data/engine";
import type { AccountSession } from "../domain/contracts";
import { readCore, readLibraryEnvelope } from "../library/storage";

export const WORKSPACES_ZONE = "notes-workspaces-v1";
export const WORKSPACE_KEY_PREFIX = "orbyn-notes:workspace:";
export const FIRST_WORKSPACE_NAME = "My notes";
export const WORKSPACE_LIMITS = Object.freeze({ name: 40, count: 50 });
const RECORD = "catalog";
const RECORD_TYPE = "notes_workspaces";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export type WorkspaceEntry = { id: string; name: string };
type WorkspaceErrorCode =
  | "name_empty"
  | "name_long"
  | "name_taken"
  | "limit"
  | "missing"
  | "unavailable";
const MESSAGES: Record<WorkspaceErrorCode, string> = {
  name_empty: "Enter a workspace name.",
  name_long: `Use ${WORKSPACE_LIMITS.name} characters or fewer.`,
  name_taken: "That name is already used.",
  limit: `You can have up to ${WORKSPACE_LIMITS.count} workspaces.`,
  missing: "This workspace isn’t available.",
  unavailable: "Workspaces can’t be changed right now. Your notes were not changed.",
};
export class WorkspaceError extends Error {
  constructor(readonly code: WorkspaceErrorCode) {
    super(MESSAGES[code]);
    this.name = "WorkspaceError";
  }
}

const fold = (name: string) => name.normalize("NFC").toLowerCase();
function checkedName(
  input: string,
  others: readonly WorkspaceEntry[],
): string {
  const name = input.trim();
  if (!name) throw new WorkspaceError("name_empty");
  if ([...name].length > WORKSPACE_LIMITS.name)
    throw new WorkspaceError("name_long");
  if (others.some((entry) => fold(entry.name) === fold(name)))
    throw new WorkspaceError("name_taken");
  return name;
}

/** Fails closed: a damaged list is reported, never replaced. */
function validateCatalog(value: unknown, ownerId: string): WorkspaceEntry[] {
  const catalog = value as { version?: unknown; workspaces?: unknown } | null;
  if (
    catalog?.version !== 1 ||
    !Array.isArray(catalog.workspaces) ||
    !catalog.workspaces.length ||
    catalog.workspaces.length > WORKSPACE_LIMITS.count
  )
    throw new WorkspaceError("unavailable");
  const entries: WorkspaceEntry[] = [];
  for (const row of catalog.workspaces as Partial<WorkspaceEntry>[]) {
    if (
      typeof row?.id !== "string" ||
      !UUID.test(row.id) ||
      typeof row.name !== "string" ||
      entries.some((entry) => entry.id === row.id)
    )
      throw new WorkspaceError("unavailable");
    try {
      if (checkedName(row.name, entries) !== row.name) throw new Error();
    } catch {
      throw new WorkspaceError("unavailable");
    }
    entries.push({ id: row.id, name: row.name });
  }
  if (entries[0]!.id !== ownerId) throw new WorkspaceError("unavailable");
  return entries;
}
function readCatalog(engine: SyncEngine, ownerId: string) {
  const raw = engine.record(WORKSPACES_ZONE, RECORD);
  if (!raw)
    return {
      exists: false,
      entries: [{ id: ownerId, name: FIRST_WORKSPACE_NAME }],
    };
  const record = JSON.parse(raw) as {
    record_type?: unknown;
    fields?: { catalog?: { value?: unknown } };
  };
  if (record.record_type !== RECORD_TYPE)
    throw new WorkspaceError("unavailable");
  return {
    exists: true,
    entries: validateCatalog(record.fields?.catalog?.value, ownerId),
  };
}

/** Runs against the owner's first library, which holds the encrypted list. */
async function catalog(
  owner: AccountSession,
  change?: (entries: WorkspaceEntry[]) => WorkspaceEntry[],
): Promise<WorkspaceEntry[]> {
  const version = lockVersion();
  const guard = () => {
    if (lockVersion() !== version) throw new WorkspaceError("unavailable");
    requireSession(owner.accountId, owner.deviceId);
  };
  guard();
  await loadEngine();
  const initial = await readRecord<DeviceRecord>("devices", owner.email);
  guard();
  if (!initial) throw new WorkspaceError("unavailable");
  const secret = await wrappingSecret(initial.wrapKey);
  let result: WorkspaceEntry[] = [];
  const apply = (record: DeviceRecord | undefined): DeviceRecord => {
    guard();
    if (
      !record ||
      record.accountId !== owner.accountId ||
      record.deviceId !== owner.deviceId
    )
      throw new WorkspaceError("unavailable");
    const keys = DeviceKeys.import(record.sealedKeys, secret);
    let engine: SyncEngine | undefined;
    try {
      engine = record.snapshot
        ? SyncEngine.restore(keys, record.snapshot, secret, Date.now())
        : SyncEngine.create(keys, record.accountId, record.deviceId);
      const current = readCatalog(engine, owner.accountId);
      if (!change) {
        result = current.entries;
        return record;
      }
      // Notes without library metadata mean the library opened read-only.
      if (
        readLibraryEnvelope(engine).value === null &&
        readCore(engine, "notes").exists
      )
        throw new WorkspaceError("unavailable");
      if (record.generation >= Number.MAX_SAFE_INTEGER)
        throw new WorkspaceError("unavailable");
      result = validateCatalog(
        { version: 1, workspaces: change(structuredClone(current.entries)) },
        owner.accountId,
      );
      if (!current.exists) engine.createZoneKey(WORKSPACES_ZONE);
      stageChecked(
        engine,
        WORKSPACES_ZONE,
        RECORD_TYPE,
        RECORD,
        {
          catalog: {
            value: { version: 1, workspaces: result },
            stamp: JSON.parse(engine.tick(Date.now())),
          },
        },
      );
      return {
        ...record,
        snapshot: engine.snapshot(secret),
        generation: record.generation + 1,
      };
    } finally {
      engine?.free();
      keys.free();
    }
  };
  try {
    if (change) await mutateRecord<DeviceRecord>("devices", owner.email, apply);
    else apply(initial);
    guard();
    return result;
  } finally {
    secret.fill(0);
  }
}

export function listWorkspaces(
  owner: AccountSession,
): Promise<WorkspaceEntry[]> {
  return catalog(owner);
}

function addable(entries: WorkspaceEntry[], input: string): string {
  if (entries.length >= WORKSPACE_LIMITS.count)
    throw new WorkspaceError("limit");
  return checkedName(input, entries);
}

export async function createWorkspace(
  owner: AccountSession,
  name: string,
): Promise<WorkspaceEntry> {
  addable(await catalog(owner), name);
  const id = crypto.randomUUID();
  const key = WORKSPACE_KEY_PREFIX + id;
  const wrapKey = await newWrappingKey();
  const secret = await wrappingSecret(wrapKey);
  const keys = DeviceKeys.create();
  let record: DeviceRecord;
  try {
    record = {
      email: key,
      owner: owner.accountId,
      accountId: id,
      deviceId: crypto.randomUUID(),
      wrapKey,
      sealedKeys: keys.export(secret),
      generation: 0,
    };
  } finally {
    secret.fill(0);
    keys.free();
  }
  requireSession(owner.accountId, owner.deviceId);
  // The record comes first: a listed workspace can then always be opened. If
  // the list is not saved, only an empty, unlisted record is left behind.
  await mutateRecord<DeviceRecord>("devices", key, () => record);
  const entries = await catalog(owner, (current) => [
    ...current,
    { id, name: addable(current, name) },
  ]);
  return entries.find((entry) => entry.id === id)!;
}

export async function renameWorkspace(
  owner: AccountSession,
  id: string,
  name: string,
): Promise<void> {
  await catalog(owner, (entries) => {
    const entry = entries.find((row) => row.id === id);
    if (!entry) throw new WorkspaceError("missing");
    entry.name = checkedName(
      name,
      entries.filter((row) => row !== entry),
    );
    return entries;
  });
}

/**
 * Returns the identity that library stores use. In an extra workspace,
 * `accountId` is the workspace ID and `email` is its storage key.
 */
export async function openWorkspace(
  owner: AccountSession,
  id: string,
): Promise<AccountSession> {
  const version = lockVersion();
  const entries = await catalog(owner);
  if (!entries.some((entry) => entry.id === id))
    throw new WorkspaceError("missing");
  if (id === owner.accountId) return { ...owner };
  const key = WORKSPACE_KEY_PREFIX + id;
  const record = await readRecord<DeviceRecord>("devices", key);
  if (
    record?.owner !== owner.accountId ||
    record.accountId !== id ||
    record.email !== key
  )
    throw new WorkspaceError("missing");
  if (lockVersion() !== version) throw new WorkspaceError("unavailable");
  const workspace: AccountSession = {
    email: key,
    accountId: id,
    deviceId: record.deviceId,
    deviceState: "trusted",
  };
  admitWorkspace(owner, workspace);
  return workspace;
}
