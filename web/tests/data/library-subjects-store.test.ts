// @vitest-environment node
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { readFile } from "node:fs/promises";
import { IDBFactory } from "fake-indexeddb";
import {
  initSync,
  DeviceKeys,
  SyncEngine,
} from "../../src/generated/wasm/orbyn_wasm.js";
import { openNotesStore } from "../../src/data";
import { establish, lock } from "../../src/account/session";
import {
  mutateRecord,
  newWrappingKey,
  readRecord,
  wrappingSecret,
  type DeviceRecord,
} from "../../src/data/database";
import {
  LibraryConflictError,
  type LibraryState,
  type NotesLibraryStore,
} from "../../src/library/contracts";
import { LIBRARY_ZONE } from "../../src/library/storage";

const identity = {
  accountId: "11111111-1111-4111-8111-111111111111",
  deviceId: "22222222-2222-4222-8222-222222222222",
  email: "subjects@example.test",
  deviceState: "trusted" as const,
};
const input = {
  title: "Synthetic note",
  document: { type: "doc" as const, content: [] },
  tags: ["class"],
};
const biology = { name: "Biology", color: "green" as const, examDate: null };
const handles = new Set<NotesLibraryStore>();
async function open() {
  const store = await openNotesStore(identity);
  handles.add(store);
  return store;
}
async function read(store: NotesLibraryStore) {
  const result = await store.library.read();
  if (result.mode !== "ready") throw new Error("fixture not ready");
  return result.snapshot;
}
const token = async (store: NotesLibraryStore) => (await read(store)).token;
const id = () => crypto.randomUUID();
async function stored(): Promise<LibraryState> {
  const record = (await readRecord<DeviceRecord>("devices", identity.email))!,
    secret = await wrappingSecret(record.wrapKey);
  const keys = DeviceKeys.import(record.sealedKeys, secret),
    engine = SyncEngine.restore(keys, record.snapshot!, secret, Date.now());
  try {
    return JSON.parse(engine.record(LIBRARY_ZONE, "workspace")!).fields.library
      .value;
  } finally {
    engine.free();
    keys.free();
    secret.fill(0);
  }
}
beforeAll(async () => {
  initSync({
    module: await readFile(
      new URL("../../src/generated/wasm/orbyn_wasm_bg.wasm", import.meta.url),
    ),
  });
});
beforeEach(async () => {
  lock();
  vi.stubGlobal("indexedDB", new IDBFactory());
  const wrapKey = await newWrappingKey(),
    secret = await wrappingSecret(wrapKey),
    keys = DeviceKeys.create();
  try {
    await mutateRecord<DeviceRecord>("devices", identity.email, () => ({
      ...identity,
      wrapKey,
      sealedKeys: keys.export(secret),
      generation: 0,
      verifiedTrust: true,
    }));
  } finally {
    keys.free();
    secret.fill(0);
  }
  establish(identity);
});
afterEach(() => {
  for (const store of handles) store.close();
  handles.clear();
  lock();
});

it("moves to version 4 on the first subject and keeps everything else", async () => {
  const store = await open();
  const first = await store.create(input);
  const note = await store.update(first.id, { title: "Edited" }, first.revision);
  const before = await stored();
  expect(before.version).toBe(2);

  const operationId = id(),
    expected = await token(store);
  const created = await store.library.createSubject(
    { ...biology, name: "  Biology  " },
    expected,
    operationId,
  );
  expect(created.subject).toMatchObject({ name: "Biology", order: 0 });

  const after = await stored();
  expect(after).toMatchObject({ version: 4, noteLinks: [], memberships: [] });
  for (const key of ["tags", "noteMetadata", "versions"] as const)
    expect(after[key]).toEqual(before[key]);
  expect(after.receipts).toEqual(expect.arrayContaining(before.receipts));
  expect(await store.get(note.id)).toEqual(note);

  const reopened = await open();
  const replay = await reopened.library.createSubject(
    biology,
    expected,
    operationId,
  );
  expect(replay).toMatchObject({ replayed: true, subject: created.subject });
  expect(replay.snapshot.subjects).toHaveLength(1);
  await expect(
    reopened.library.createSubject(
      { ...biology, name: "Maths" },
      expected,
      id(),
    ),
  ).rejects.toBeInstanceOf(LibraryConflictError);
  await expect(
    reopened.library.createSubject(biology, await token(reopened), id()),
  ).rejects.toThrow(/subject_name_conflict/);
  // The library still accepts ordinary writes at version 4.
  await reopened.update(note.id, { title: "Again" }, note.revision);
  expect((await stored()).version).toBe(4);
});

it("updates and deletes a subject without touching its notes", async () => {
  const store = await open();
  const note = await store.create(input);
  const subject = (
    await store.library.createSubject(biology, await token(store), id())
  ).subject!;
  const updated = await store.library.updateSubject(
    subject.id,
    { name: "Science", color: "blue", examDate: "2027-06-01" },
    await token(store),
    id(),
  );
  expect(updated.subject).toMatchObject({
    name: "Science",
    color: "blue",
    examDate: "2027-06-01",
    revision: 2,
  });

  const deleted = await store.library.deleteSubject(
    subject.id,
    await token(store),
    id(),
  );
  expect(deleted.subject!.state).toBe("deleted");
  await expect(
    store.library.updateSubject(subject.id, biology, await token(store), id()),
  ).rejects.toThrow(/subject_missing/);
  expect(await store.get(note.id)).toEqual(note);

  await store.erase();
  expect(await stored()).toMatchObject({ version: 2 });
  expect((await read(store)).subjects).toEqual([]);
});
