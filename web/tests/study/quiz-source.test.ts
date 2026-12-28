import { expect, it } from "vitest";
import { emptyStudy } from "../../src/collections/validation";
import type { LibrarySnapshot } from "../../src/library/contracts";
import { resolveQuizSource, type QuizChoice } from "../../src/quiz/source";
import { initialSchedule } from "../../src/study/scheduler";

const at = new Date("2026-10-03T14:00Z");
const ids = ["a", "b", "foreign", "trash", "loose", "gone", "none"];
const library: Pick<LibrarySnapshot, "token" | "subjects" | "notes" | "memberships"> = {
  token: { epoch: "epoch", revision: 1 },
  subjects: ["one", "two"].map(id => ({
    id, name: id, state: "active", color: "blue", order: 0, revision: 1,
    examDate: null, createdAt: at.toISOString(), updatedAt: at.toISOString(),
    topics: [{ id: "topic", name: "Topic" }],
  })),
  memberships: ids.slice(0, 4).map(noteId => ({
    noteId, subjectId: noteId === "foreign" ? "two" : "one", topicId: "topic",
  })),
  notes: ids.slice(0, 5).map(id => ({
    id, title: id, tags: [], document: { type: "doc", content: [] }, revision: 1,
    createdAt: new Date(+at - Number(id === "b")).toISOString(),
    updatedAt: at.toISOString(), trashedAt: id === "trash" ? at.toISOString() : null,
  })),
};
const study = emptyStudy();
for (const id of ids) {
  study.entries.push({
    id, deckId: "deck", type: "basic", front: id, back: id, tags: [], revision: 1,
    source: id === "none" ? null : { noteId: id, noteRevision: 1, quote: id },
  });
  study.cards.push({
    id, entryId: id, key: "basic:forward", revision: 1,
    schedule: initialSchedule(new Date(+at + Number(id === "b"))),
  });
}
const resolve = (choice: QuizChoice) => resolveQuizSource(library, study, "one", choice);

it("intersects every note choice with live membership, including local midnight", () => {
  for (const choice of [
    { kind: "topics", topicIds: ["topic"] }, { kind: "notes", noteIds: ids },
  ] as const) {
    expect(resolve(choice).notes.map(n => n.id)).toEqual(["a", "b"]);
    expect(resolve(choice).cards).toEqual([]);
  }
  expect(resolve({
    kind: "dates", from: "2026-10-04", through: "2026-10-04", timeZone: "Australia/Melbourne",
  }).notes.map(n => n.id)).toEqual(["a"]);
});

it("counts missing sources only among candidates and never includes source bodies", () => {
  const due = resolve({ kind: "due", at });
  expect(due.cards.map(c => c.card.id)).toEqual(["a"]);
  expect(due).toMatchObject({ notes: [], missingSourceCount: 2 });
  const chosen = resolve({ kind: "cards", cardIds: ["b", "foreign", "loose", "trash", "none"] });
  expect(chosen.cards.map(c => c.card.id)).toEqual(["b"]);
  expect(chosen.missingSourceCount).toBe(1);
});
