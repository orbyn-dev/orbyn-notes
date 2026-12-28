// @vitest-environment node
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { readFile } from "node:fs/promises";
import { IDBFactory } from "fake-indexeddb";
import { initSync, DeviceKeys, SyncEngine } from "../../src/generated/wasm/orbyn_wasm.js";
import { openNotesStore } from "../../src/data";
import { establish, lock } from "../../src/account/session";
import {
  mutateRecord,
  newWrappingKey,
  readRecord,
  wrappingSecret,
  type DeviceRecord,
} from "../../src/data/database";
import { LibraryConflictError, type LibraryState, type NotesLibraryStore } from "../../src/library/contracts";
import { validateLibrary } from "../../src/library/validation";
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
    return JSON.parse(engine.record(LIBRARY_ZONE, "workspace")!).fields.library.value;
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
  vi.unstubAllGlobals();
  lock();
});

it("upgrades only on a valid material write and replays after reopening", async () => {
  const store = await open(), lib = store.library;
  const first = await lib.createSubject(biology, await token(store), id());
  const guard = first.snapshot.token, op = id();
  const link = { kind: "link" as const, subjectId: first.subject!.id, topicId: null,
    title: "Reading", note: "a".repeat(2000), url: " HTTPS://Example.test/A " };
  for (const url of ["file:///a", "https://user:pass@example.test", "https://", "https://a/" + "a".repeat(2048)])
    await expect(lib.createMaterial({ ...link, url }, guard, op)).rejects.toThrow(/library_invalid/);
  expect((await read(store)).materials).toEqual([]);
  expect((await stored()).version).toBe(4);
  const created = await lib.createMaterial(link, guard, op);
  expect(created.material).toMatchObject({ url: link.url.trim() });
  const state = await stored();
  expect(state.version).toBe(5);
  const item = created.material!;
  for (const materials of [[item, item], [{ ...item, extra: true }], [{ ...item, subjectId: id() }]])
    expect(() => validateLibrary({ ...state, materials }, [])).toThrow(/library_invalid/);
  for (const version of [4, 6])
    expect(() => validateLibrary({ ...state, version }, [])).toThrow(/library_invalid/);
  const originalURL = URL;
  vi.stubGlobal("URL", class { constructor() { throw new Error("parser changed"); } });
  expect((await read(store)).materials).toEqual([item]);
  await expect(lib.createMaterial(link, created.snapshot.token, id())).rejects.toThrow(/library_invalid/);
  vi.stubGlobal("URL", originalURL);
  const reopened = (await open()).library;
  expect((await reopened.createMaterial(link, guard, op)).replayed).toBe(true);
  await expect(lib.createMaterial(link, guard, id())).rejects.toBeInstanceOf(LibraryConflictError);
  const key = created.material!.id;
  const update = id(), changed = { ...link, title: "Updated reading", url: "https://new.test" };
  const edited = await lib.updateMaterial(key, changed, created.snapshot.token, update);
  expect(edited.material).toMatchObject({ revision: 2, title: changed.title });
  expect((await lib.deleteMaterial(key, edited.snapshot.token, id())).snapshot.materials).toEqual([]);
  const deleted = await stored(), bytes = JSON.stringify(deleted);
  for (const text of [link.title, link.url.trim(), changed.title, changed.url, link.note])
    expect(bytes).not.toContain(text);
  for (const receipt of deleted.receipts.filter(r => r.id === op || r.id === update)) {
    const original = receipt.arguments;
    receipt.arguments = JSON.stringify([link.title]);
    expect(() => validateLibrary(deleted, [])).toThrow(/library_invalid/);
    receipt.arguments = original;
  }
  expect((await lib.createMaterial(link, guard, op)).replayed).toBe(true);
  expect((await lib.updateMaterial(key, changed, created.snapshot.token, update)).replayed).toBe(true);
  await expect(lib.updateMaterial(key, link, created.snapshot.token, update)).rejects.toThrow(/operation_conflict/);
});

it("keeps attachments in one subject and replays the deletion count", async () => {
  const store = await open(), lib = store.library;
  const note = await store.create(input);
  const subjectId = (await lib.createSubject(biology, await token(store), id())).subject!.id;
  const topicId = (await lib.createTopic(subjectId, "Cells", await token(store), id())).topic!.id;
  const task = { kind: "homework" as const, title: "Read", note: "", subjectId, topicId,
    dueDate: "2028-02-29", noteIds: [note.id] };
  const empty = await lib.createMaterial({ ...task, noteIds: [] }, await token(store), id());
  const guard = empty.snapshot.token;
  for (const [bad, error] of [[{ ...task, subjectId: id() }, /subject_missing/],
    [{ ...task, topicId: id() }, /topic_missing/], [task, /note_missing/]] as const) {
    await expect(lib.createMaterial(bad, guard, id())).rejects.toThrow(error);
    await expect(lib.updateMaterial(empty.material!.id, bad, guard, id())).rejects.toThrow(error);
    expect(store.persistence()).toEqual({ status: "ready" });
    expect((await read(store)).token).toEqual(guard);
  }
  await lib.deleteMaterial(empty.material!.id, guard, id());
  await lib.setNoteSubject(note.id, { subjectId, topicId }, await token(store), id());
  const created = await lib.createMaterial(task, await token(store), id());
  const done = await lib.setHomeworkDone(created.material!.id, true, created.snapshot.token, id());
  expect(done.material).toMatchObject({ doneAt: expect.any(String) });
  await lib.deleteTopic(subjectId, topicId, done.snapshot.token, id());
  const other = await lib.createSubject({ ...biology, name: "Art" }, await token(store), id());
  const moved = await lib.setNoteSubject(note.id, { subjectId: other.subject!.id, topicId: null },
    other.snapshot.token, id());
  expect(moved.snapshot.materials).toMatchObject([{ topicId: null, noteIds: [] }]);
  const op = id();
  for (const replayed of [false, true])
    expect(await lib.deleteSubject(subjectId, moved.snapshot.token, op)).toMatchObject({
      removedCount: 1, replayed, snapshot: { materials: [] },
    });
});
