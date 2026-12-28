import { expect, it } from "vitest";
import { applyQuizChange, proposeQuizChange, undoQuizChange } from "../../src/quiz/changes";
import type { QuizQuestion } from "../../src/quiz/contracts";

function question(id: string, level: QuizQuestion["level"]): QuizQuestion {
  return {
    id, level, topicId: null, prompt: id, options: ["a", "b", "c", "d"], answer: 0,
    hint: null, explanation: null, origin: { kind: "card", entryId: id, cardKey: "basic:forward" },
  };
}
const a = question("a", 2), b = question("b", 1), c = question("c", 3);
const draft = { subjectId: "s", questions: [a, b] };
const pool = { subjectId: "s", questions: [a, b, c] };

it("previews swaps without mutating the draft and isolates undo from later edits", () => {
  const change = proposeQuizChange(draft, { kind: "harder", id: "a" }, pool);
  expect(draft.questions).toEqual([a, b]);
  const applied = applyQuizChange(change);
  expect(applied.questions).toEqual([c, b]);
  expect(proposeQuizChange(applied, { kind: "easier", id: "c" }, pool).after).toEqual(draft);
  applied.questions[1]!.options.pop();
  expect(undoQuizChange(change)).toEqual(draft);
});

it("edits by identity and rejects invalid orders, shortages and foreign pools", () => {
  const edit = (action: Parameters<typeof proposeQuizChange>[1]) =>
    proposeQuizChange(draft, action, pool).after.questions;
  expect(edit({ kind: "remove", id: "a" })).toEqual([b]);
  expect(edit({ kind: "replace", id: "b", replacementId: "c" })).toEqual([a, c]);
  expect(edit({ kind: "reorder", ids: ["b", "a"] })).toEqual([b, a]);
  expect(edit({ kind: "count", count: 3 })).toEqual([a, b, c]);
  expect(edit({ kind: "count", count: 1 })).toEqual([a]);
  expect(() => edit({ kind: "reorder", ids: ["a", "a"] })).toThrow();
  expect(() => edit({ kind: "count", count: 4 })).toThrow();
  expect(() => proposeQuizChange(draft, { kind: "count", count: 3 },
    { ...pool, subjectId: "other" })).toThrow("subject");
});
