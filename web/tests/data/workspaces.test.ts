// @vitest-environment node
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { readFile } from "node:fs/promises";
import { IDBFactory, IDBObjectStore } from "fake-indexeddb";
import { initSync, DeviceKeys } from "../../src/generated/wasm/orbyn_wasm.js";
import { openNotesStore } from "../../src/data";
import { openLocalSession } from "../../src/data/local";
import {
  mutateRecord,
  newWrappingKey,
  openDatabase,
  readRecord,
  wrappingSecret,
  type DeviceRecord,
} from "../../src/data/database";
import { establish, lock, requireSession } from "../../src/account/session";
import { openCollectionsStore } from "../../src/collections/store";
import { createDeck } from "../../src/study/model";
import type { AccountSession } from "../../src/domain/contracts";
import {
  createWorkspace,
  listWorkspaces,
  openWorkspace,
  renameWorkspace,
  WORKSPACE_KEY_PREFIX,
} from "../../src/workspaces/catalog";

beforeAll(async () => {
  initSync({
    module: await readFile(
      new URL("../../src/generated/wasm/orbyn_wasm_bg.wasm", import.meta.url),
    ),
  });
});
beforeEach(() => {
  lock();
  vi.stubGlobal("indexedDB", new IDBFactory());
});
afterEach(() => {
  vi.restoreAllMocks();
});
const note = (title: string) => ({
  title,
  tags: [title.toLowerCase()],
  document: {
    type: "doc" as const,
    content: [
      { type: "paragraph", content: [{ type: "text", text: `${title} body` }] },
    ],
  },
});
const code = (value: string) => expect.objectContaining({ code: value });
async function titles(session: AccountSession) {
  const store = await openNotesStore(session);
  try {
    return (await store.list()).map((row) => row.title);
  } finally {
    store.close();
  }
}
async function add(session: AccountSession, title: string) {
  const store = await openNotesStore(session);
  await store.create(note(title));
  store.close();
}
async function devices(): Promise<DeviceRecord[]> {
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const request = db
        .transaction("devices")
        .objectStore("devices")
        .getAll();
      request.onsuccess = () => resolve(request.result as DeviceRecord[]);
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}
async function accountOwner(): Promise<AccountSession> {
  const wrapKey = await newWrappingKey(),
    secret = await wrappingSecret(wrapKey),
    keys = DeviceKeys.create();
  const owner: AccountSession = {
    accountId: crypto.randomUUID(),
    deviceId: crypto.randomUUID(),
    email: "person@example.test",
    deviceState: "trusted",
  };
  await mutateRecord<DeviceRecord>("devices", owner.email, () => ({
    email: owner.email,
    accountId: owner.accountId,
    deviceId: owner.deviceId,
    wrapKey,
    sealedKeys: keys.export(secret),
    generation: 0,
    verifiedTrust: true,
  }));
  keys.free();
  return owner;
}

it("treats an existing library as the first workspace without rewriting it", async () => {
  const owner = await openLocalSession();
  await add(owner, "Existing");
  const before = await readRecord<DeviceRecord>("devices", owner.email);
  expect(await listWorkspaces(owner)).toEqual([
    { id: owner.accountId, name: "My notes" },
  ]);
  expect(await openWorkspace(owner, owner.accountId)).toEqual(owner);
  expect(await readRecord("devices", owner.email)).toEqual(before);
  expect(await titles(owner)).toEqual(["Existing"]);
});

it("keeps notes, tags and collections apart and reopens each workspace", async () => {
  const owner = await openLocalSession();
  await add(owner, "Alpha");
  const { id } = await createWorkspace(owner, "Work");
  const work = await openWorkspace(owner, id);
  await add(work, "Beta");
  const collections = await openCollectionsStore(work);
  const before = await collections.read();
  await collections.update(before, (current) => ({
    ...current,
    study: createDeck(current.study, "Work deck", new Date()),
  }));
  collections.close();
  lock();
  const again = await openLocalSession();
  const reopened = await openWorkspace(again, id);
  expect(reopened).toEqual(work);
  expect(await titles(again)).toEqual(["Alpha"]);
  expect(await titles(reopened)).toEqual(["Beta"]);
  const first = await openCollectionsStore(again),
    second = await openCollectionsStore(reopened);
  expect((await first.read()).study.decks).toEqual([]);
  expect((await second.read()).study.decks[0]).toMatchObject({
    title: "Work deck",
  });
  first.close();
  second.close();
  const library = await openNotesStore(again);
  const read = await library.library.read();
  expect(
    read.mode === "ready" && read.snapshot.tags.map((tag) => tag.name),
  ).toEqual(["alpha"]);
  library.close();
});

it("stores workspace names only in encrypted form", async () => {
  const owner = await openLocalSession();
  await createWorkspace(owner, "Secret project");
  for (const record of await devices()) {
    const { wrapKey: _key, sealedKeys, snapshot, ...plain } = record;
    expect(JSON.stringify(plain)).not.toContain("Secret project");
    for (const bytes of [sealedKeys, snapshot ?? new Uint8Array()])
      expect(new TextDecoder().decode(bytes)).not.toContain("Secret project");
  }
});

it("checks names when creating and renaming", async () => {
  const owner = await openLocalSession();
  const work = await createWorkspace(owner, " Work ");
  expect(work.name).toBe("Work");
  await expect(createWorkspace(owner, "  ")).rejects.toEqual(code("name_empty"));
  await expect(createWorkspace(owner, "x".repeat(41))).rejects.toEqual(
    code("name_long"),
  );
  await expect(createWorkspace(owner, "wORK")).rejects.toEqual(
    code("name_taken"),
  );
  await expect(renameWorkspace(owner, owner.accountId, "work")).rejects.toEqual(
    code("name_taken"),
  );
  await renameWorkspace(owner, work.id, "WORK");
  await renameWorkspace(owner, owner.accountId, "Home");
  expect(await listWorkspaces(owner)).toEqual([
    { id: owner.accountId, name: "Home" },
    { id: work.id, name: "WORK" },
  ]);
  await expect(
    renameWorkspace(owner, crypto.randomUUID(), "Other"),
  ).rejects.toEqual(code("missing"));
  expect(await devices()).toHaveLength(2);
});

it("keeps both workspaces when two are created at once", async () => {
  const owner = await openLocalSession();
  await Promise.all([
    createWorkspace(owner, "One"),
    createWorkspace(owner, "Two"),
  ]);
  expect((await listWorkspaces(owner)).map((row) => row.name).sort()).toEqual([
    "My notes",
    "One",
    "Two",
  ]);
});

it("never lists or opens another owner's workspace", async () => {
  const local = await openLocalSession();
  const mine = await createWorkspace(local, "Local project");
  const account = await accountOwner();
  establish(account);
  const theirs = await createWorkspace(account, "Account project");
  expect((await listWorkspaces(account)).map((row) => row.name)).toEqual([
    "My notes",
    "Account project",
  ]);
  await expect(openWorkspace(account, mine.id)).rejects.toEqual(code("missing"));
  await expect(listWorkspaces(local)).rejects.toThrow();
  const again = await openLocalSession();
  await expect(openWorkspace(again, theirs.id)).rejects.toEqual(code("missing"));
  expect((await listWorkspaces(again)).map((row) => row.name)).toEqual([
    "My notes",
    "Local project",
  ]);
});

it("refuses a listed workspace whose record belongs to someone else", async () => {
  const owner = await openLocalSession();
  const { id } = await createWorkspace(owner, "Work");
  await mutateRecord<DeviceRecord>("devices", WORKSPACE_KEY_PREFIX + id, (row) => ({
    ...row!,
    owner: crypto.randomUUID(),
  }));
  await expect(openWorkspace(owner, id)).rejects.toEqual(code("missing"));
});

it("erases one workspace without touching the list or the other", async () => {
  const owner = await openLocalSession();
  await add(owner, "Alpha");
  const { id } = await createWorkspace(owner, "Work");
  const work = await openWorkspace(owner, id);
  await add(work, "Beta");
  const list = await listWorkspaces(owner);
  const first = await openNotesStore(owner);
  await first.erase();
  first.close();
  expect(await listWorkspaces(owner)).toEqual(list);
  expect(await titles(owner)).toEqual([]);
  expect(await titles(work)).toEqual(["Beta"]);
  await add(owner, "Gamma");
  const second = await openNotesStore(work);
  await second.erase();
  second.close();
  expect(await titles(work)).toEqual([]);
  expect(await titles(owner)).toEqual(["Gamma"]);
});

it("lists nothing new when saving the list fails", async () => {
  const owner = await openLocalSession();
  await add(owner, "Alpha");
  const put = IDBObjectStore.prototype.put;
  vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(function (
    this: IDBObjectStore,
    value: unknown,
    key?: IDBValidKey,
  ) {
    if (key === owner.email) throw new Error("disk full");
    return put.call(this, value, key);
  } as typeof put);
  await expect(createWorkspace(owner, "Work")).rejects.toThrow("disk full");
  vi.restoreAllMocks();
  expect(await listWorkspaces(owner)).toHaveLength(1);
  expect(await titles(owner)).toEqual(["Alpha"]);
});

it("leaves no access when a lock arrives while a workspace opens", async () => {
  const owner = await openLocalSession();
  const { id } = await createWorkspace(owner, "Work");
  const work = await openWorkspace(owner, id);
  lock();
  const again = await openLocalSession();
  const opening = openWorkspace(again, id);
  lock();
  await expect(opening).rejects.toThrow();
  expect(() => requireSession(work.accountId, work.deviceId)).toThrow();
});

it("closes an open workspace library on lock", async () => {
  const owner = await openLocalSession();
  const { id } = await createWorkspace(owner, "Work");
  const store = await openNotesStore(await openWorkspace(owner, id));
  lock();
  await expect(store.list()).rejects.toThrow();
});

it("preserves the workspace catalog after a clock rollback", async () => {
  const owner = await openLocalSession(), now = Date.now();
  const clock = vi.spyOn(Date, "now").mockReturnValue(now + 72 * 3600_000);
  await renameWorkspace(owner, owner.accountId, "Home");
  clock.mockReturnValue(now);
  await expect(renameWorkspace(owner, owner.accountId, "Work")).rejects.toEqual(code("clock_behind"));
  expect(await listWorkspaces(owner)).toEqual([{ id: owner.accountId, name: "Home" }]);
});
