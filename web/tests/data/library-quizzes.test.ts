// @vitest-environment node
import * as storage from "../../src/library/storage";
import * as quizzes from "../../src/library/quizzes";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { readFile } from "node:fs/promises";
import { IDBFactory } from "fake-indexeddb";
import { initSync, DeviceKeys, SyncEngine } from "../../src/generated/wasm/orbyn_wasm.js";
import { createNoteLinkService } from "../../src/links/store";
import { openNotesStore } from "../../src/data";
import { openLocalSession, LOCAL_LIBRARY_KEY } from "../../src/data/local";
import { lock } from "../../src/account/session";
import { mutateRecord, readRecord, wrappingSecret, type DeviceRecord } from "../../src/data/database";
import { LibraryCapacityError, type NotesLibraryStore, type QuizInput, type QuizLibraryState } from "../../src/library/contracts";
import { quizForAttempt, QuizStorageError } from "../../src/library/quizzes";
import { jsonBytes, validateLibrary } from "../../src/library/validation";
import { LIBRARY_ZONE } from "../../src/library/storage";
import { resumeAttempt, startAttempt } from "../../src/quiz/attempt";
import { scoreAttempt } from "../../src/quiz/score";

const id = () => crypto.randomUUID();
let store: NotesLibraryStore;
beforeAll(async () => {
  initSync({ module: await readFile(new URL("../../src/generated/wasm/orbyn_wasm_bg.wasm", import.meta.url)) });
});
beforeEach(async () => {
  vi.stubGlobal("indexedDB", new IDBFactory());
  store = await openNotesStore(await openLocalSession());
});
afterEach(() => { store.close(); lock(); vi.unstubAllGlobals(); });
async function read() {
  const result = await store.library.read();
  if (result.mode !== "ready") throw new Error("fixture");
  return result.snapshot;
}
async function stored(change?: (state: QuizLibraryState) => void): Promise<QuizLibraryState> {
  const record = (await readRecord<DeviceRecord>("devices", LOCAL_LIBRARY_KEY))!;
  const secret = await wrappingSecret(record.wrapKey), keys = DeviceKeys.import(record.sealedKeys, secret);
  const engine = SyncEngine.restore(keys, record.snapshot!, secret, Date.now());
  try {
    const value = JSON.parse(engine.record(LIBRARY_ZONE, "workspace")!).fields.library.value;
    if (change) {
      change(value);
      engine.stage(LIBRARY_ZONE, "notes_library_metadata", "workspace", JSON.stringify({
        library: { value, stamp: JSON.parse(engine.tick(Date.now())) },
      }));
      await mutateRecord<DeviceRecord>("devices", LOCAL_LIBRARY_KEY, current => ({
        ...current!, snapshot: engine.snapshot(secret), generation: current!.generation + 1,
      }));
    }
    return value;
  } finally { engine.free(); keys.free(); secret.fill(0); }
}
async function fixture(material = false) {
  const lib = store.library;
  const note = await store.create({ title: "Cells", document: { type: "doc", content: [] }, tags: [] });
  await stored(s => Object.assign(s, { version: 3, noteLinks: [] }));
  expect(await read()).toMatchObject({ quizzes: [], attempts: [] });
  const first = await lib.createSubject({ name: "Bio", color: "green", examDate: null }, (await read()).token, id());
  const subjectId = first.subject!.id;
  const topicId = (await lib.createTopic(subjectId, "Cells", first.snapshot.token, id())).topic!.id;
  const fields: QuizInput = { subjectId, title: "Practice", kind: "exam", timer: { mode: "total", seconds: 60 },
    reveal: "end", questions: [{ id: "a", prompt: "Private question", options: ["Private answer", "B", "C", "D"],
      level: 1, answer: 0, hint: null, explanation: null, topicId,
      origin: { kind: "note", noteId: note.id, noteRevision: 1, passage: "Private passage" } }] };
  await expect(lib.createQuiz(fields, (await read()).token, id())).rejects.toBeInstanceOf(QuizStorageError);
  expect(store.persistence()).toEqual({ status: "ready" });
  await lib.setNoteSubject(note.id, { subjectId, topicId }, (await read()).token, id());
  if (material) await lib.createMaterial({ kind: "link", title: "Read", subjectId, topicId,
    url: "https://example.test", note: "" }, (await read()).token, id());
  expect((await stored()).version).toBe(material ? 5 : 4);
  const guard = (await read()).token, op = id();
  const { quiz, snapshot } = await lib.createQuiz(fields, guard, op);
  expect((await stored()).version).toBe(6);
  expect((await lib.createQuiz(fields, guard, op)).replayed).toBe(true);
  const session = startAttempt(quiz!, id(), 0, () => 0);
  await lib.saveAttempt(session.save(), 0, null, snapshot.token, id());
  return { lib, note, fields, quiz: quiz!, session, subjectId, topicId };
}

it("resumes and scores the original exam after edit, topic deletion and quiz deletion", async () => {
  const { lib, quiz, session, fields, subjectId, topicId } = await fixture();
  const guard = (await read()).token;
  await expect(lib.saveAttempt({ ...session.save(), id: id() }, 0, null, guard, id())).rejects.toThrow("attempt_conflict");
  const bad = { ...fields, questions: fields.questions.map(q => ({ ...q, topicId: id() })) };
  await expect(lib.updateQuiz(quiz.id, bad, guard, id())).rejects.toMatchObject({ code: "topic_missing" });
  await expect(lib.saveAttempt({ ...session.save(), quizId: id() }, 0, 1, guard, id())).rejects.toBeInstanceOf(QuizStorageError);
  expect(store.persistence()).toEqual({ status: "ready" });
  await lib.updateQuiz(quiz.id, { ...fields, title: "New", kind: "quiz" }, guard, id());
  const cleared = await lib.deleteTopic(subjectId, topicId, (await read()).token, id());
  expect(cleared.snapshot.quizzes[0]!.questions[0]!.topicId).toBeNull();
  const deleted = await lib.deleteQuiz(quiz.id, cleared.snapshot.token, id());
  const row = (await read()).attempts[0]!, source = quizForAttempt(row);
  expect(source).toMatchObject({ title: "Practice", kind: "exam", questions: [{ topicId: null }] });
  const done = resumeAttempt(source, row.attempt, row.index, 1).step({ type: "finish" }, 2).save();
  const op = id(), save = () => lib.saveAttempt(done, 0, row.revision, deleted.snapshot.token, op);
  const saved = await save();
  expect((await save()).replayed).toBe(true);
  expect(scoreAttempt(source, saved.snapshot.attempts[0]!.attempt).unanswered).toBe(1);
  await expect(lib.saveAttempt(done, 0, 2, saved.snapshot.token, id())).rejects.toThrow("attempt_finished");
  expect(JSON.stringify((await stored()).receipts)).not.toContain("Private");
  expect((await lib.deleteAttempt(done.id, saved.snapshot.token, id())).snapshot.attempts).toEqual([]);
});

it("preserves v6 on repair and purge, counts subject contents and erases", async () => {
  const { lib, note, subjectId } = await fixture(true);
  await stored(s => Object.assign(s, { noteLinks: null }));
  const links = createNoteLinkService(store);
  try {
    expect((await links.verifyGraph()).status).toBe("invalid");
    await links.commitRepair(await links.prepareRepair(await links.currentToken()));
  }
  finally { links.close(); }
  await store.trash(note.id, note.revision);
  await lib.emptyTrash((await read()).token, id());
  expect((await read()).quizzes[0]!.questions).toHaveLength(1);
  const guard = (await read()).token, op = id();
  for (const replayed of [false, true])
    expect(await lib.deleteSubject(subjectId, guard, op)).toMatchObject({
      removedCount: 3, replayed, snapshot: { quizzes: [], attempts: [], materials: [] },
    });
  await store.erase();
  expect((await stored()).version).toBe(2);
});

it("bounds both lists and their combined encoded size", async () => {
  const { note, quiz, fields, lib } = await fixture(), state = await stored();
  const row = state.attempts[0]!;
  expect(() => validateLibrary({ ...state, attempts: [{ ...row, index: 1 }] }, [note])).toThrow("library_invalid");
  const big = { ...quiz.questions[0]!, prompt: "界".repeat(4000) };
  for (const extra of [{ quizzes: Array(501) }, { attempts: Array(2001) },
    { quizzes: Array.from({ length: 8 }, () => ({ ...quiz, id: id(),
      questions: Array.from({ length: 100 }, () => ({ ...big, id: id() })) })) }])
    expect(() => validateLibrary({ ...state, ...extra }, [note])).toThrow(LibraryCapacityError);
  const guard = (await read()).token;
  await stored(s => {
    while (s.quizzes.length < 500) s.quizzes.push({ ...quiz, id: id() });
  });
  await expect(lib.createQuiz(fields, guard, id())).rejects.toBeInstanceOf(LibraryCapacityError);
  expect(store.persistence()).toEqual({ status: "ready" });
  await store.erase();
  expect(await read()).toMatchObject({ quizzes: [], attempts: [] });
});

const single = 512 * 1024;
function sizedQuiz(base: QuizLibraryState["quizzes"][number], bytes: number) {
  const quiz = { ...base, id: id(), questions: Array.from({ length: 45 }, () =>
    ({ ...base.questions[0]!, id: id(), prompt: "a" })) };
  let left = bytes - jsonBytes(quiz);
  for (const q of quiz.questions) {
    const n = Math.min(left, 3999 * 3);
    q.prompt += "界".repeat(Math.floor(n / 3)) + "a".repeat(n % 3);
    left -= n;
  }
  expect(jsonBytes(quiz)).toBe(bytes);
  return quiz;
}

it("rejects broken Unicode before staging and measures each quiz in UTF-8", async () => {
  const { lib, fields, quiz } = await fixture();
  const guard = (await read()).token;
  await expect(lib.createQuiz({ ...fields, title: "x\ud83d" }, guard, id()))
    .rejects.toMatchObject({ code: "invalid_quiz" });
  const input = (n: number) => ({ ...fields, questions: sizedQuiz(quiz, n).questions });
  await expect(lib.createQuiz(input(single + 1), guard, id())).rejects.toBeInstanceOf(LibraryCapacityError);
  const result = await lib.createQuiz(input(single), guard, id());
  expect(jsonBytes(result.quiz)).toBe(single);
});

it("reserves completion space at the exact 4 MiB boundary and checks it on read", async () => {
  const { lib, session, quiz, fields, note } = await fixture();
  // One blank answer. Three safe integers, null to extended ISO, null to "unsure".
  const growth = 3 * 15 + 25 + 4;
  const state = await stored(s => {
    for (let i = 0; i < 7; i++) s.quizzes.push(sizedQuiz(quiz, single));
    const used = jsonBytes({ quizzes: s.quizzes, attempts: s.attempts });
    s.quizzes.push(sizedQuiz(quiz, 4 * 1024 * 1024 - used - 1 - growth));
    s.attempts = [];
  });
  const longer = { ...quiz, title: quiz.title + "!" };
  const token = (await read()).token;
  const blank = session.save();
  await expect(lib.saveAttempt({ ...blank, id: blank.id + "x" }, 0, null, token, id()))
    .rejects.toBeInstanceOf(LibraryCapacityError);
  const started = await lib.saveAttempt(blank, 0, null, token, id());
  const guard = started.snapshot.token;
  await expect(lib.updateQuiz(quiz.id, { ...fields, title: longer.title }, guard, id()))
    .rejects.toBeInstanceOf(LibraryCapacityError);
  state.attempts = started.snapshot.attempts;
  state.quizzes[0] = { ...longer, revision: 2 };
  expect(() => validateLibrary(state, [note])).toThrow(LibraryCapacityError);
  const done = session.step({ type: "confidence", value: "unsure" }, 1).step({ type: "finish" }, 12345).save();
  await lib.saveAttempt(done, 0, 1, guard, id());
  expect((await read()).attempts[0]!.attempt).toEqual(done);
});

it("validates stored quizzes once for a title edit and reports staging failures", async () => {
  const { note } = await fixture();
  const validation = vi.spyOn(quizzes, "validateQuizzes");
  const stage = vi.spyOn(storage, "stageLibrary");
  try {
    stage.mockImplementationOnce(() => { throw new LibraryCapacityError(); });
    await expect(store.update(note.id, { title: "Edit" }, note.revision)).rejects.toBeInstanceOf(LibraryCapacityError);
    expect.soft(store.persistence().status).toBe("failed");
    validation.mockClear();
    const edited = await store.update(note.id, { title: "Edit" }, note.revision);
    expect(validation).toHaveBeenCalledTimes(1);
    await stored(s => { s.attempts[0]!.revision = 0; });
    await expect(store.update(note.id, { title: "Again" }, edited.revision)).rejects.toThrow("library_invalid");
  } finally { vi.restoreAllMocks(); }
});

it("autosaves and finishes an open attempt after another window deletes its topic", async () => {
  const { lib, session, subjectId, topicId } = await fixture();
  const cleared = await lib.deleteTopic(subjectId, topicId, (await read()).token, id());
  const active = session.step({ type: "answer", choice: 2 }, 1);
  const input = active.save();
  const saved = await lib.saveAttempt(input, 0, 1, cleared.snapshot.token, id());
  expect(input.questions[0]!.topicId).toBe(topicId);
  expect(saved.snapshot.attempts[0]!.attempt.questions[0]!.topicId).toBeNull();
  const done = active.step({ type: "finish" }, 2).save();
  expect(done.questions[0]!.topicId).toBe(topicId);
  await lib.saveAttempt(done, 0, 2, saved.snapshot.token, id());
  const result = (await read()).attempts[0]!.attempt;
  expect(result.finishedAt).not.toBeNull();
  expect(result.questions[0]!.topicId).toBeNull();
});

it("guards autosaves even with a refreshed library token", async () => {
  const { lib, session } = await fixture();
  const row = (await read()).attempts[0]!;
  expect(row.revision).toBe(1);
  const changed = session.step({ type: "answer", choice: 2 }, 1).save();
  const token = (await read()).token, op = id();
  const saved = await lib.saveAttempt(changed, 0, row.revision, token, op);
  await expect(lib.saveAttempt(changed, 0, 2, token, op)).rejects.toThrow("operation_conflict");
  expect(saved.snapshot.attempts[0]!.revision).toBe(2);
  for (const stale of [null, 1])
    await expect(lib.saveAttempt(row.attempt, 0, stale, saved.snapshot.token, id())).rejects.toThrow("attempt_conflict");
  expect((await read()).attempts[0]!.attempt).toEqual(changed);
  const removed = await lib.deleteAttempt(changed.id, saved.snapshot.token, id());
  await expect(lib.saveAttempt(changed, 0, 2, removed.snapshot.token, id())).rejects.toThrow("attempt_missing");
  expect((await read()).attempts).toEqual([]);
});
