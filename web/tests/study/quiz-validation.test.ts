import { validateQuiz, validateAttempt } from "../../src/quiz/validation";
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

it("rejects invalid exams, duplicate options, oversized quizzes and unknown fields", () => {
  const q = quiz.questions[0]!;
  for (const patch of [
    { kind: "exam", reveal: "end" }, { kind: "exam", timer: { mode: "total", seconds: 1 } },
    { questions: [{ ...q, options: ["a", "A ", "c", "d"] }] },
    { questions: Array.from({ length: 101 }, (_, i) => ({ ...q, id: String(i) })) },
    { questions: [q, q] }, { title: " ".repeat(300) + "x" }, { extra: true },
  ]) expect(() => validateQuiz({ ...quiz, ...patch })).toThrow();
});

it("binds answers, origins and elapsed time to a validated snapshot", () => {
  const a = startAttempt(quiz, "run", 0, () => 0).step({ type: "finish" }, 100).result!;
  validateAttempt(a, quiz);
  for (const patch of [
    { answers: [...a.answers].reverse() }, { elapsedMs: 99 }, { quizRevision: 2 },
    { answers: a.answers.map(r => ({ ...r, locked: false })) },
    { questions: a.questions.map(q => ({ ...q, answer: 0 })) },
    { questions: a.questions.map(q => ({ ...q, origin: { ...q.origin, noteId: "other" } })) },
  ]) expect(() => validateAttempt({ ...a, ...patch }, quiz)).toThrow();
});
