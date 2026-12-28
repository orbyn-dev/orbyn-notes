// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Note } from "../../src/domain/contracts";
import { emptyLibrary, removeNotes, snapshot } from "../../src/library/model";
import type {
  SourceLibraryState,
  SubjectLibraryState,
} from "../../src/library/contracts";
import {
  normalizeLibrary,
  validateLibrary,
} from "../../src/library/validation";

const at = "2026-11-11T00:00:00.000Z";
const note: Note = {
  id: "opaque note",
  title: "",
  document: { type: "doc", content: [] },
  tags: [],
  createdAt: at,
  updatedAt: at,
  trashedAt: null,
  revision: 1,
};
const subjectId = "11111111-1111-4111-8111-111111111111";
const topicId = "22222222-2222-4222-8222-222222222222";
const otherId = "33333333-3333-4333-8333-333333333333";

function linked() {
  const base = emptyLibrary() as SourceLibraryState;
  base.noteMetadata = [
    { noteId: note.id, revision: 1, pinned: false, tagIds: [] },
  ];
  return { ...base, version: 3 as const, noteLinks: [] };
}
function filed(): SubjectLibraryState {
  return {
    ...linked(),
    version: 4,
    subjects: [
      {
        id: subjectId,
        name: "Biology",
        color: "green",
        examDate: "2028-02-29",
        topics: [{ id: topicId, name: "Cells" }],
        order: 0,
        revision: 1,
        createdAt: at,
        updatedAt: at,
        state: "active",
      },
    ],
    memberships: [{ noteId: note.id, subjectId, topicId }],
  };
}

describe("subject records", () => {
  it("reads older versions unchanged and without subjects", () => {
    const { noteLinks: _links, ...source } = linked();
    const { anchors: _a, sourceReceipts: _r, ...legacy } = source;
    const v2 = { ...source, version: 2 };
    for (const stored of [{ ...legacy, version: 1 }, v2, linked()]) {
      const before = structuredClone(stored);
      const state = normalizeLibrary(stored, [note]);
      expect(state.version).toBe(stored.version === 1 ? 2 : stored.version);
      expect(stored).toEqual(before);
      expect(snapshot(state, [note])).toMatchObject({
        subjects: [],
        memberships: [],
      });
    }
    // Subject fields belong to version 4 only.
    for (const stored of [v2, linked()])
      expect(() =>
        validateLibrary({ ...stored, subjects: [], memberships: [] }, [note]),
      ).toThrow(/library_invalid/);
  });

  it("accepts version 4 and drops the membership with its note", () => {
    const state = validateLibrary(filed(), [note]);
    expect(snapshot(state, [note])).toMatchObject({
      subjects: [{ name: "Biology" }],
      memberships: [{ noteId: note.id, subjectId, topicId }],
    });
    removeNotes(state, new Set([note.id]));
    expect(validateLibrary(state, []).version).toBe(4);
    expect(snapshot(state, []).memberships).toEqual([]);
  });

  it.each<[string, (state: any) => void]>([
    ["unknown version", (s) => (s.version = 5)],
    ["missing field", (s) => delete s.memberships],
    ["unknown subject key", (s) => (s.subjects[0].extra = 1)],
    ["hex colour", (s) => (s.subjects[0].color = "#00ff00")],
    ["impossible date", (s) => (s.subjects[0].examDate = "2027-02-29")],
    ["untrimmed name", (s) => (s.subjects[0].name = " Biology")],
    ["duplicate subject id", (s) => s.subjects.push({ ...s.subjects[0] })],
    [
      "duplicate active name",
      (s) => s.subjects.push({ ...s.subjects[0], id: otherId, topics: [] }),
    ],
    [
      "duplicate topic id",
      (s) => s.subjects[0].topics.push({ id: topicId, name: "Genes" }),
    ],
    [
      "duplicate topic name",
      (s) => s.subjects[0].topics.push({ id: otherId, name: "Cells" }),
    ],
    ["dangling subject", (s) => (s.memberships[0].subjectId = otherId)],
    ["dangling topic", (s) => (s.memberships[0].topicId = otherId)],
    ["deleted subject", (s) => (s.subjects[0].state = "deleted")],
    ["unknown note", (s) => (s.memberships[0].noteId = "gone")],
    ["two memberships", (s) => s.memberships.push({ ...s.memberships[0] })],
  ])("fails closed on %s", (_name, corrupt) => {
    const state = filed();
    corrupt(state);
    expect(() => validateLibrary(state, [note])).toThrow(/library_invalid/);
  });

  it("fails closed over the topic limit", () => {
    const state = filed();
    state.subjects[0]!.topics = Array.from({ length: 201 }, () => ({
      id: crypto.randomUUID(),
      name: "Topic",
    }));
    expect(() => validateLibrary(state, [note])).toThrow(/library_capacity/);
  });
});
