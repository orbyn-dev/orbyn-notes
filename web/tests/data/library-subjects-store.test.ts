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
  // Clearing an unfiled note is not a subject write.
  await store.library.setNoteSubject(note.id, null, await token(store), id());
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

it("files notes and never leaves a dangling membership", async () => {
  const store = await open();
  const note = await store.create(input),
    other = await store.create({ ...input, title: "Other" });
  const subject = (
    await store.library.createSubject(biology, await token(store), id())
  ).subject!;
  const topic = (
    await store.library.createTopic(
      subject.id,
      "Cells",
      await token(store),
      id(),
    )
  ).topic!;
  const target = { subjectId: subject.id, topicId: topic.id };
  for (const noteId of [note.id, other.id])
    await store.library.setNoteSubject(
      noteId,
      target,
      await token(store),
      id(),
    );
  await store.library.renameTopic(
    subject.id,
    topic.id,
    "Genes",
    await token(store),
    id(),
  );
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
    topics: [{ name: "Genes" }],
  });

  await store.trash(other.id, other.revision);
  expect((await read(store)).memberships).toHaveLength(2);
  await store.library.emptyTrash(await token(store), id());
  expect((await read(store)).memberships).toEqual([
    { noteId: note.id, ...target },
  ]);

  const untopiced = await store.library.deleteTopic(
    subject.id,
    topic.id,
    await token(store),
    id(),
  );
  expect(untopiced.snapshot.memberships).toEqual([
    { noteId: note.id, subjectId: subject.id, topicId: null },
  ]);
  await expect(
    store.library.setNoteSubject(note.id, target, await token(store), id()),
  ).rejects.toThrow(/topic_missing/);

  const deleted = await store.library.deleteSubject(
    subject.id,
    await token(store),
    id(),
  );
  expect(deleted.snapshot.memberships).toEqual([]);
  expect(deleted.snapshot.subjects[0]!.state).toBe("deleted");
  expect(await store.get(note.id)).toEqual(note);

  await store.erase();
  expect(await stored()).toMatchObject({ version: 2 });
  expect((await read(store)).subjects).toEqual([]);
});

it("checks trimmed topic names within each subject", async () => {
  const store = await open();
  const library = store.library;
  const first = await library.createSubject(biology, await token(store), id());
  const subjectId = first.subject!.id;
  const cells = await library.createTopic(
    subjectId,
    "Cells",
    first.snapshot.token,
    id(),
  );
  const genes = await library.createTopic(
    subjectId,
    "Genes",
    cells.snapshot.token,
    id(),
  );
  const expected = genes.snapshot.token;
  await expect(
    library.createTopic(subjectId, " Cells ", expected, id()),
  ).rejects.toThrow(/topic_name_conflict/);
  await expect(
    library.renameTopic(subjectId, genes.topic!.id, "Cells", expected, id()),
  ).rejects.toThrow(/topic_name_conflict/);
  const renamed = await library.renameTopic(
    subjectId,
    genes.topic!.id,
    "GENES",
    expected,
    id(),
  );
  expect(renamed.topic!.name).toBe("GENES");
  const other = await library.createSubject(
    { ...biology, name: "Science" },
    renamed.snapshot.token,
    id(),
  );
  await library.createTopic(
    other.subject!.id,
    "Cells",
    other.snapshot.token,
    id(),
  );
});
