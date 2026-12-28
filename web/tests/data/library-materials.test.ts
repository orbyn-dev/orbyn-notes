// @vitest-environment node
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { readFile } from "node:fs/promises";
import { openCollectionsStore } from "../../src/collections/store";
import * as files from "../../src/files/store";
import { noteLinkOwner, studySourceOwner } from "../../src/library/store";
import { notesSearchData } from "../../src/search/source";
import { exportMarkdown } from "../../src/transfer";
import { NOTES_ZONE, readIndex, saveIndex, syncOwners } from "../../src/sync/model";

import { IDBFactory, IDBKeyRange } from "fake-indexeddb";
import { initSync, DeviceKeys, SyncEngine } from "../../src/generated/wasm/orbyn_wasm.js";
import { createNoteLinkService } from "../../src/links/store";
import { openNotesStore } from "../../src/data";
import { establish, lock } from "../../src/account/session";
import {
  mutateRecord,
  newWrappingKey,
  readRecord,
  wrappingSecret,
  type DeviceRecord,
} from "../../src/data/database";
import { LibraryCapacityError, LibraryConflictError, type MaterialLibraryState, type LibraryState, type NotesLibraryStore } from "../../src/library/contracts";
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
async function stored(change?: (state: MaterialLibraryState) => void): Promise<LibraryState> {
  const record = (await readRecord<DeviceRecord>("devices", identity.email))!,
    secret = await wrappingSecret(record.wrapKey);
  const keys = DeviceKeys.import(record.sealedKeys, secret),
    engine = SyncEngine.restore(keys, record.snapshot!, secret, Date.now());
  try {
    const value = JSON.parse(engine.record(LIBRARY_ZONE, "workspace")!).fields.library.value;
    if (change) {
      change(value);
      engine.stage(LIBRARY_ZONE, "notes_library_metadata", "workspace", JSON.stringify({
        library: { value, stamp: JSON.parse(engine.tick(Date.now())) },
      }));
      await mutateRecord<DeviceRecord>("devices", identity.email, current => ({
        ...current!, snapshot: engine.snapshot(secret), generation: current!.generation + 1,
      }));
    }
    return value;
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
  vi.restoreAllMocks();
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

it("preserves v5 through index repair, detaches purged notes and erases materials", async () => {
  const store = await open(), lib = store.library, note = await store.create(input);
  const subjectId = (await lib.createSubject(biology, await token(store), id())).subject!.id;
  const target = { subjectId, topicId: null };
  await lib.setNoteSubject(note.id, target, await token(store), id());
  const task = await lib.createMaterial({ ...target, kind: "homework", title: "Read", note: "",
    dueDate: null, noteIds: [note.id] }, await token(store), id());
  await stored(state => Object.assign(state, { noteLinks: null }));
  const links = createNoteLinkService(store);
  try {
    expect((await links.verifyGraph()).status).toBe("invalid");
    await links.commitRepair(await links.prepareRepair(await links.currentToken()));
    expect(await stored()).toMatchObject({ version: 5, materials: [task.material] });
  } finally { links.close(); }
  await store.trash(note.id, note.revision);
  await lib.emptyTrash(await token(store), id());
  expect(await stored()).toMatchObject({ version: 5, materials: [{ noteIds: [] }] });
  await store.erase();
  expect((await stored()).version).toBe(2);
  expect((await read(store)).materials).toEqual([]);
});

it("allows edits at 2,000 materials but rejects another create without a write", async () => {
  const store = await open(), lib = store.library;
  const subjectId = (await lib.createSubject(biology, await token(store), id())).subject!.id;
  const link = { kind: "link" as const, subjectId, topicId: null, title: "Read", note: "", url: "https://a.test" };
  const { material, snapshot } = await lib.createMaterial(link, await token(store), id());
  await stored(state => {
    if (material?.kind !== "link") throw new Error("expected link");
    while (state.materials.length < 2000) state.materials.push({ ...material!, id: id() });
  });
  await expect(lib.createMaterial(link, snapshot.token, id())).rejects.toBeInstanceOf(LibraryCapacityError);
  expect(store.persistence()).toEqual({ status: "ready" });
  const edit = await lib.updateMaterial(material!.id, { ...link, title: "New" }, snapshot.token, id());
  expect(edit.material?.title).toBe("New");
});

const blob = new Blob(["%PDF-example"]);
async function pdfFixture() {
  vi.stubGlobal("IDBKeyRange", IDBKeyRange);
  const store = await open(), lib = store.library;
  const first = await lib.createSubject(biology, await token(store), id());
  const fields = { subjectId: first.subject!.id, title: "Book", topicId: null, note: "" };
  const op = id(), add = () => lib.addPdf(fields, blob, first.snapshot.token, op);
  return { store, lib, fields, add };
}

it("keeps PDF references sealed across projections, conflicts, edits and replay", async () => {
  const { store, lib, fields, add } = await pdfFixture();
  const put = vi.spyOn(files, "putFile");
  const sync = syncOwners.get(store)!;
  await sync(engine => {
    const index = readIndex(engine);
    index.enabled = true;
    index.zone = NOTES_ZONE + identity.deviceId;
    engine.createZoneKey(index.zone);
    saveIndex(engine, index);
  });
  const [a, b] = await Promise.all([add(), add()]);
  const [created, replay] = a.replayed ? [b, a] as const : [a, b] as const;
  expect(replay.replayed).toBe(true);
  expect(put).toHaveBeenCalledTimes(1);
  const ref = await put.mock.results[0]!.value;
  const key = created.material!.id;
  const edit = await lib.updateMaterial(key, { ...fields, kind: "pdf", title: "New" }, created.snapshot.token, id());
  expect(edit.material).toMatchObject({ size: blob.size, title: "New" });
  expect(await lib.readPdf(key)).toEqual(new Uint8Array(await blob.arrayBuffer()));
  const conflict = await lib.deleteMaterial(key, created.snapshot.token, id()).catch(e => e);
  expect(conflict).toBeInstanceOf(LibraryConflictError);
  const note = await store.create(input), snapshot = await read(store), state = await stored();
  expect(state.version).toBe(7);
  (await openCollectionsStore(identity)).close();
  const edits = await sync(engine => Object.entries(readIndex(engine).events)
    .map(([id, zone]) => JSON.parse(engine.record(zone, id)!)), false, true);
  expect(edits).toHaveLength(1);
  const visible = JSON.stringify([created, replay, edit, conflict, snapshot, state.receipts,
    await noteLinkOwner(store).read(), await studySourceOwner(store).read(),
    notesSearchData(snapshot.notes, snapshot.token, snapshot), exportMarkdown([note]),
    edits]);
  for (const secret of [ref.key, ref.fileId]) {
    expect(JSON.stringify(state)).toContain(secret);
    expect(visible).not.toContain(secret);
  }
  if (!("materials" in state)) throw new Error("missing materials");
  const pdf = state.materials[0]!;
  for (const bad of [{ key: "A".repeat(43) + "B" }, { fileId: "bad" }, { size: 26 * 1024 * 1024 }])
    expect(() => validateLibrary({ ...state, materials: [{ ...pdf, ...bad }] }, [note])).toThrow(/library_invalid/);
  expect(() => validateLibrary({ ...state, materials: [pdf, { ...pdf, id: id() }] }, [note])).toThrow(/library_invalid/);
  expect(() => validateLibrary({ ...state, version: 6 }, [note])).toThrow(/library_invalid/);
  await lib.deleteMaterial(key, snapshot.token, id());
  await expect(files.readFile(identity.accountId, ref)).rejects.toMatchObject({ code: "missing" });
});

it("sweeps old orphans under an exclusive lock, preserving live files until subject deletion", async () => {
  const { lib, fields, add } = await pdfFixture();
  const modes: string[] = [];
  vi.stubGlobal("navigator", { locks: { request: (_: string, options: LockOptions, run: () => unknown) => {
    modes.push(options.mode!); return run();
  } } });
  const orphan = await files.putFile(identity.accountId, new Uint8Array(await blob.arrayBuffer()));
  const put = vi.spyOn(files, "putFile");
  const created = await add(), ref = await put.mock.results[0]!.value;
  vi.spyOn(Date, "now").mockReturnValue(Date.now() + 86_400_100);
  const next = await open();
  expect(modes).toContain("shared");
  await vi.waitFor(() => expect(modes).toContain("exclusive"));
  await vi.waitFor(() => expect(files.readFile(identity.accountId, orphan)).rejects.toMatchObject({ code: "missing" }));
  expect(await next.library.readPdf(created.material!.id)).toHaveLength(blob.size);
  await lib.deleteSubject(fields.subjectId, created.snapshot.token, id());
  await expect(files.readFile(identity.accountId, ref)).rejects.toMatchObject({ code: "missing" });
});

it("cleans up a stale add across erase and cancels reads on lock", async () => {
  vi.stubGlobal("navigator", {});
  const { add } = await pdfFixture(), other = await open();
  const save = files.putFile, put = vi.spyOn(files, "putFile");
  put.mockImplementationOnce(async (...args) => {
    const ref = await save(...args);
    await other.erase();
    return ref;
  });
  await expect(add()).rejects.toThrow(/epoch|erased/);
  await expect(files.readFile(identity.accountId, await put.mock.results[0]!.value)).rejects.toMatchObject({ code: "missing" });
  const fresh = await pdfFixture(), result = await fresh.add();
  const pending = fresh.lib.readPdf(result.material!.id);
  lock();
  await expect(pending).rejects.toThrow();
  expect(await files.readFile(identity.accountId, await put.mock.results[1]!.value)).toHaveLength(blob.size);
});

it("keeps committed bytes after notification failure and tolerates failed cleanup", async () => {
  const { add, lib, store } = await pdfFixture();
  const put = vi.spyOn(files, "putFile");
  vi.spyOn(BroadcastChannel.prototype, "postMessage").mockImplementationOnce(() => { throw new Error("notify"); });
  await expect(add()).rejects.toThrow("notify");
  const result = await add();
  expect(result.replayed).toBe(true);
  expect(put).toHaveBeenCalledTimes(1);
  const ref = await put.mock.results[0]!.value;
  const key = result.material!.id;
  expect(await lib.readPdf(key)).toHaveLength(blob.size);
  vi.spyOn(files, "removeFile").mockRejectedValueOnce(new Error("blocked"));
  await lib.deleteMaterial(key, result.snapshot.token, id());
  expect(JSON.stringify(await stored())).not.toContain(ref.key);
  expect(await files.readFile(identity.accountId, ref)).toHaveLength(blob.size);
  await store.erase();
  await expect(files.readFile(identity.accountId, ref)).rejects.toMatchObject({ code: "missing" });
});

it("checks the prefix before a full read and cancels between file and library commits", async () => {
  const { lib, fields, store } = await pdfFixture();
  const bad = new Blob(["not a PDF"]), full = vi.spyOn(bad, "arrayBuffer");
  const expected = await token(store);
  await expect(lib.addPdf(fields, bad, expected, id())).rejects.toMatchObject({ code: "not_pdf" });
  expect(full).not.toHaveBeenCalled();
  const cancel = new AbortController(), save = files.putFile;
  const put = vi.spyOn(files, "putFile").mockImplementationOnce(async (...args) => {
    const ref = await save(...args);
    cancel.abort();
    return ref;
  });
  await expect(lib.addPdf(fields, blob, expected, id(), cancel.signal)).rejects.toMatchObject({ name: "AbortError" });
  expect((await stored()).version).toBe(4);
  await expect(files.readFile(identity.accountId, await put.mock.results[0]!.value)).rejects.toMatchObject({ code: "missing" });
});

it("rejects stale note and link writes atomically until the clock catches up", async () => {
  const store = await open(), lib = store.library;
  const subject = await lib.createSubject(biology, await token(store), id());
  const now = Date.now(), future = now + 72 * 3600_000;
  const clock = vi.spyOn(Date, "now").mockReturnValue(future);
  const note = await store.create(input);
  const link = await lib.createMaterial({
    kind: "link", title: "Reading", note: "", url: "https://example.test",
    subjectId: subject.subject!.id, topicId: null,
  }, await token(store), id());
  const before = await read(store);
  clock.mockReturnValue(now);
  const behind = { code: "clock_behind" };
  await expect(store.create({ ...input, tags: ["new"] })).rejects.toMatchObject(behind);
  await expect(store.update(note.id, { title: "Edit" }, note.revision)).rejects.toMatchObject(behind);
  await expect(lib.deleteMaterial(link.material!.id, before.token, id())).rejects.toMatchObject(behind);
  expect(await read(store)).toEqual(before);
  expect(await read(await open())).toEqual(before);
  clock.mockReturnValue(future + 1);
  await lib.deleteMaterial(link.material!.id, before.token, id());
  expect(store.persistence().status).toBe("ready");
  expect((await read(await open())).materials).toEqual([]);
});

it("accepts an hour of skew when the engine advances its clock", async () => {
  const store = await open(), now = Date.now();
  const clock = vi.spyOn(Date, "now").mockReturnValue(now + 3600_000);
  const note = await store.create(input);
  clock.mockReturnValue(now);
  await store.update(note.id, { title: "Edit" }, note.revision);
  expect((await read(await open())).notes).toMatchObject([{ title: "Edit" }]);
});

it("rolls back a newly staged core when only library metadata is ahead", async () => {
  const now = Date.now();
  const clock = vi.spyOn(Date, "now").mockReturnValue(now + 72 * 3600_000);
  const store = await open();
  const before = await readRecord<DeviceRecord>("devices", identity.email);
  clock.mockReturnValue(now);
  await expect(store.create(input)).rejects.toMatchObject({ code: "clock_behind" });
  expect((await readRecord<DeviceRecord>("devices", identity.email))!.generation).toBe(before!.generation);
  expect((await read(await open())).notes).toEqual([]);
});

it("refuses a PDF key purge and all writes while core is 72 hours ahead", async () => {
  const { store, lib, fields } = await pdfFixture();
  const now = Date.now(), future = now + 72 * 3600_000;
  const clock = vi.spyOn(Date, "now").mockReturnValue(future);
  await store.create(input);
  const { material, snapshot } = await lib.addPdf(fields, blob, await token(store), id());
  const key = material!.id, bytes = new Uint8Array(await blob.arrayBuffer());
  const ids = () => files.ownerFileIds(identity.accountId);
  const saved = await ids();
  expect(saved).toHaveLength(1);
  clock.mockReturnValue(now);
  const behind = { code: "clock_behind" };
  await expect(lib.deleteMaterial(key, snapshot.token, id())).rejects.toMatchObject(behind);
  expect(await lib.readPdf(key)).toEqual(bytes);
  await expect(store.create(input)).rejects.toMatchObject(behind);
  await expect(lib.addPdf(fields, blob, snapshot.token, id())).rejects.toMatchObject(behind);
  expect(await ids()).toEqual(saved);
  const reopened = await open();
  expect(await read(reopened)).toEqual(snapshot);
  expect(await reopened.library.readPdf(key)).toEqual(bytes);
  clock.mockReturnValue(future + 1);
  await reopened.library.deleteMaterial(key, snapshot.token, id());
  expect(await ids()).toEqual([]);
});

it.each(["pdf", "subject", "erase", "scan"])("bounds stalled file cleanup during %s", async action => {
  vi.stubGlobal("navigator", {});
  const { store, lib, fields, add } = await pdfFixture();
  const { material, snapshot } = await add();
  let finishScan!: (ids: string[]) => void, failRemoval!: (error: Error) => void;
  if (action === "scan") {
    vi.spyOn(files, "ownerFileIds").mockReturnValueOnce(new Promise(resolve => { finishScan = resolve; }));
  } else {
    vi.spyOn(files, "removeFile").mockReturnValueOnce(new Promise((_, reject) => { failRemoval = reject; }));
  }
  if (action === "pdf") await lib.deleteMaterial(material!.id, snapshot.token, id());
  else if (action === "subject") await lib.deleteSubject(fields.subjectId, snapshot.token, id());
  else await store.erase();
  expect((await read(store)).materials).toEqual([]);
  if (action === "scan") {
    const fresh = await pdfFixture(), added = await fresh.add();
    finishScan(await files.ownerFileIds(identity.accountId));
    expect(await fresh.lib.readPdf(added.material!.id)).toHaveLength(blob.size);
  } else failRemoval(new Error("late storage failure"));
}, 3500);

it.each([false, true])("sweeps a validated v2 library on reopen after erase=%s", async erased => {
  vi.stubGlobal("IDBKeyRange", IDBKeyRange);
  vi.stubGlobal("navigator", {});
  const store = await open();
  await store.create(input);
  if (erased) await store.erase();
  expect((await stored()).version).toBe(2);
  const owner = identity.accountId;
  await files.putFile(owner, new Uint8Array(await blob.arrayBuffer()));
  vi.spyOn(Date, "now").mockReturnValue(Date.now() + 86_400_100);
  vi.stubGlobal("navigator", { locks: { request: (_: string, options: LockOptions, run: () => unknown) => {
    expect(options.mode).toBe("exclusive");
    return run();
  } } });
  await open();
  await vi.waitFor(async () => expect(await files.ownerFileIds(owner)).toEqual([]));
});

it.each([0, 1])("reads the library again on open only when there are files (%i)", async count => {
  vi.stubGlobal("IDBKeyRange", IDBKeyRange);
  vi.stubGlobal("navigator", {});
  await (await open()).create(input);
  if (count) await files.putFile(identity.accountId, new Uint8Array(await blob.arrayBuffer()));
  let sweep!: () => Promise<unknown>;
  vi.stubGlobal("navigator", { locks: { request: (_: string, __: LockOptions, run: typeof sweep) => { sweep = run; return Promise.resolve(); } } });
  await open();
  const restore = vi.spyOn(SyncEngine, "restore");
  await sweep();
  expect(restore).toHaveBeenCalledTimes(count);
});
