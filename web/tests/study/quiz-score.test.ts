import { scoreAttempt } from "../../src/quiz/score";
import { expect, it } from "vitest";
import type { Quiz } from "../../src/quiz/contracts";
import { startAttempt } from "../../src/quiz/attempt";

const date = new Date(0).toISOString();
const quiz: Quiz = {
  id: "quiz", subjectId: "subject", title: "Counting", kind: "quiz", reveal: "each",
  createdAt: date, updatedAt: date, revision: 1, timer: { mode: "off" },
  questions: ["a", "b", "c"].map((id, i) => ({
    id, topicId: i ? null : "one", level: i ? 2 : 1, prompt: "One plus one?",
    options: ["2", "3", "4", "5"], answer: 0, hint: "Count", explanation: "Two",
    origin: { kind: "note", noteId: "n", noteRevision: 1, passage: "1+1=2" },
  })),
};

it("scores shuffled choices, including blanks in the denominator regardless of help", () => {
  const s = startAttempt(quiz, "run", 0, () => 0)
    .step({ type: "hint" }, 1)
    .step({ type: "flag" }, 2)
    .step({ type: "confidence", value: "guess" }, 3)
    .step({ type: "answer", choice: 3 }, 4)
    .step({ type: "check" }, 100);
  expect(s.feedback?.answer).toBe(3);
  const a = s.step({ type: "answer", choice: 0 }, 100)
    .step({ type: "go", index: 1 }, 100)
    .step({ type: "answer", choice: 1 }, 110)
    .step({ type: "finish" }, 120).result!;
  expect(a.answers[0]).toMatchObject({ hintUsed: true, flagged: true, confidence: "guess" });
  const score = scoreAttempt(quiz, a);
  expect(score).toMatchObject({ right: 1, wrong: 1, unanswered: 1, percent: 33,
    missedIds: ["c", "a"], slowIds: ["b"] });
  expect(score.byLevel.get(2)?.percent).toBe(50);
  expect(score.byTopic.get("one")?.unanswered).toBe(1);
  expect(score.timeMs.get("c")).toBe(20);
  const open = { ...a, finishedAt: null, answers: a.answers.map(r => ({ ...r, locked: false })) };
  expect(() => scoreAttempt(quiz, open)).toThrow("unfinished_attempt");
});
