import { expect, it } from "vitest";
import type { Quiz } from "../../src/quiz/contracts";
import { resumeAttempt, startAttempt } from "../../src/quiz/attempt";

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

it("settles time on navigation, ignores clock rollback and locks a timed-out question", () => {
  const timed: Quiz = { ...quiz, timer: { mode: "question", seconds: 1 } };
  const s = startAttempt(timed, "run", 0, () => 0)
    .step({ type: "go", index: 1 }, 600)
    .step({ type: "pause" }, 800)
    .step({ type: "tick" }, 3000)
    .step({ type: "resume" }, 4000)
    .step({ type: "go", index: 0 }, 3900)
    .step({ type: "answer", choice: 0 }, 4500);
  expect(s.answers[0]).toMatchObject({ elapsedMs: 1000, choice: null, locked: true });
  expect(s.answers[1]?.elapsedMs).toBe(200);
  expect(s.elapsedMs).toBe(1200);
});

it("withholds exam feedback and submits the last timely answer at the deadline", () => {
  const exam: Quiz = { ...quiz, kind: "exam", reveal: "end", timer: { mode: "total", seconds: 1 } };
  const s = startAttempt(exam, "run", 0, () => 0)
    .step({ type: "hint" }, 10)
    .step({ type: "answer", choice: 1 }, 100)
    .step({ type: "check" }, 500);
  expect(s.question).not.toHaveProperty("answer");
  expect(s.question.hint).toBeNull();
  expect(s.feedback).toBeNull();
  expect(s.result).toBeNull();
  const done = s.step({ type: "answer", choice: 3 }, 999).step({ type: "answer", choice: 2 }, 1200);
  expect(done.result).toMatchObject({ elapsedMs: 1000, finishedAt: new Date(1000).toISOString() });
  expect(done.result?.answers[0]?.choice).toBe(3);
  const retry = startAttempt(exam, "again", 2000, () => 0, done.result!);
  expect(retry).toMatchObject({ timer: { mode: "off" }, reveal: "each" });
  expect(retry.answers.map(r => r.questionId).sort()).toEqual(["a", "c"]);
  expect(quiz.questions[0]?.options[0]).toBe("2");
});

it("stops the whole-quiz clock while a checked answer is read, then runs again", () => {
  const timed: Quiz = { ...quiz, timer: { mode: "total", seconds: 2 } };
  const read = startAttempt(timed, "run", 0, () => 0)
    .step({ type: "answer", choice: 0 }, 400)
    .step({ type: "check" }, 500)
    .step({ type: "tick" }, 60_000);
  expect(read).toMatchObject({ elapsedMs: 500, result: null });
  const next = read.step({ type: "go", index: 1 }, 61_000);
  expect(next.elapsedMs).toBe(500);
  expect(next.step({ type: "tick" }, 63_000).result).toMatchObject({ elapsedMs: 2000 });
});

it("reopens a saved attempt paused, with time away and a rolled-back clock not counted", () => {
  const timed: Quiz = { ...quiz, timer: { mode: "total", seconds: 10 } };
  const left = startAttempt(timed, "run", 5000, () => 0)
    .step({ type: "answer", choice: 2 }, 6000)
    .step({ type: "go", index: 1 }, 7000);
  const back = resumeAttempt(timed, left.save(), 1, 0);
  expect(back).toMatchObject({ paused: true, index: 1, elapsedMs: 2000 });
  expect(back.answers).toEqual(left.answers);
  const done = back.step({ type: "resume" }, 90_000).step({ type: "finish" }, 91_000).result!;
  expect(done.elapsedMs).toBe(3000);
  expect(() => resumeAttempt(timed, done, 0, 0)).toThrow("invalid_resume");
  expect(() => resumeAttempt({ ...timed, revision: 2 }, left.save(), 0, 0)).toThrow("invalid_quiz");
});
