import type { Quiz, QuizAnswer, QuizAttempt } from "./contracts";
import { rules, validateAttempt, validateQuiz } from "./validation";
import { scoreAttempt } from "./score";

export type QuizAction =
  | { type: "tick" | "pause" | "resume" | "finish" | "flag" | "hint" | "check" }
  | { type: "go"; index: number }
  | { type: "answer"; choice: number | null }
  | { type: "confidence"; value: QuizAnswer["confidence"] };

function shuffle<T>(items: T[], random: () => number) {
  for (let i = items.length - 1; i > 0; i--) {
    const n = random();
    if (!(n >= 0 && n < 1)) throw new Error("invalid_random");
    const j = Math.floor(n * (i + 1));
    [items[i], items[j]] = [items[j]!, items[i]!];
  }
}

export function startAttempt(source: Quiz, id: string, now: number, random: () => number, retryOf?: QuizAttempt) {
  validateQuiz(source);
  const quiz = structuredClone(source);
  const missed = retryOf && new Set(scoreAttempt(quiz, retryOf).missedIds);
  if (retryOf && (!missed?.size || id === retryOf.id)) throw new Error("invalid_retry");
  const questions = structuredClone(quiz.questions.filter(q => !missed || missed.has(q.id)));
  shuffle(questions, random);
  for (const q of questions) {
    const correct = q.options[q.answer]!;
    shuffle(q.options, random);
    q.answer = q.options.indexOf(correct);
  }
  const attempt: QuizAttempt = {
    id, quizId: quiz.id, quizRevision: quiz.revision, mode: missed ? "retry" : "full",
    questions, startedAt: new Date(now).toISOString(), finishedAt: null, elapsedMs: 0,
    answers: questions.map(q => ({
      questionId: q.id, choice: null, locked: false, elapsedMs: 0,
      flagged: false, hintUsed: false, confidence: null,
    })),
  };
  validateAttempt(attempt, quiz);
  return session(quiz, attempt, 0, false, instant(now));
}

/** Reopens an attempt left part way. It starts paused, and time away does not count. */
export function resumeAttempt(source: Quiz, saved: QuizAttempt, index: number, now: number) {
  validateAttempt(saved, source);
  if (saved.finishedAt !== null || !saved.answers[index]) throw new Error("invalid_resume");
  // The device clock may have moved back since. An attempt never ends before its own time.
  const last = Math.max(instant(now), Date.parse(saved.startedAt) + saved.elapsedMs);
  return session(structuredClone(source), structuredClone(saved), index, true, last);
}

function instant(ms: number) {
  if (!Number.isSafeInteger(ms) || !Number.isFinite(+new Date(ms))) throw new Error("invalid_time");
  return ms;
}

// Keep the snapshot private until submission. Each transition returns a fresh view.
function session(quiz: Quiz, attempt: QuizAttempt, index: number, paused: boolean, last: number) {
  const { timer, reveal, hints } = rules(quiz, attempt.mode);
  const q = attempt.questions[index]!;
  const answer = attempt.answers[index]!;
  const done = attempt.finishedAt !== null;
  const visible = done || (reveal === "each" && answer.locked);

  function step(action: QuizAction, now: number): QuizSession {
    const at = Math.max(last, instant(now));
    const answers = attempt.answers.slice();
    const row = answers[index] = { ...answer };
    const next = { ...attempt, answers };
    const finish = (end: number) => {
      next.finishedAt = new Date(end).toISOString();
      next.answers = answers.map(r => ({ ...r, locked: true }));
      return session(quiz, next, index, false, end);
    };
    if (done) return session(quiz, attempt, index, false, last);
    if (paused) {
      if (action.type === "finish") return finish(at);
      return session(quiz, attempt, index, action.type !== "resume", at);
    }

    // Settle the old question before acting, including on a late submit or navigation.
    // A checked answer stops the clock while its feedback is read.
    const remaining = row.locked ? Infinity : timer.mode === "total" ? timer.seconds * 1000 - attempt.elapsedMs :
      timer.mode === "question" ? timer.seconds * 1000 - row.elapsedMs : Infinity;
    const delta = Math.min(at - last, remaining);
    if (!row.locked) {
      next.elapsedMs += delta;
      row.elapsedMs += delta;
      instant(next.elapsedMs);
    }
    if (delta === remaining && timer.mode === "total") return finish(last + delta);
    if (delta === remaining && timer.mode === "question") row.locked = true;
    if (action.type === "finish") return finish(at);
    if (action.type === "flag") row.flagged = !row.flagged;
    if (!row.locked) {
      if (action.type === "answer" && [null, 0, 1, 2, 3].includes(action.choice)) row.choice = action.choice;
      if (action.type === "check" && reveal === "each" && row.choice !== null) row.locked = true;
      if (action.type === "hint" && hints && q.hint) row.hintUsed = true;
      if (action.type === "confidence" && [null, "sure", "unsure", "guess"].includes(action.value))
        row.confidence = action.value;
    }
    const target = action.type === "go" && Number.isInteger(action.index) && answers[action.index]
      ? action.index : index;
    return session(quiz, next, target, action.type === "pause", at);
  }

  return {
    step, index, paused, elapsedMs: attempt.elapsedMs, timer: { ...timer }, reveal,
    answers: attempt.answers.map(r => ({ ...r })),
    question: { id: q.id, prompt: q.prompt, options: [...q.options], level: q.level,
      hasHint: hints && !!q.hint, hint: answer.hintUsed ? q.hint : null },
    feedback: visible ? { answer: q.answer, explanation: q.explanation } : null,
    /** For encrypted storage only. It holds the right answers, so never show it. */
    save: () => structuredClone(attempt),
    result: done ? structuredClone(attempt) : null,
  };
}

export type QuizSession = ReturnType<typeof session>;
