import type { Quiz, QuizAttempt, QuizQuestion } from "./contracts";

function requireValid(ok: unknown): asserts ok {
  if (!ok) throw new Error("invalid_quiz");
}

function fields(value: unknown, names: string) {
  const keys = names.split(" ");
  requireValid(value && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype &&
    Reflect.ownKeys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key)));
}

function text(value: unknown, max = 256): asserts value is string {
  requireValid(typeof value === "string" && value.length <= max && value.trim() && !/[\uD800-\uDFFF]/u.test(value));
}

function integer(n: number, min = 0, max = Number.MAX_SAFE_INTEGER) {
  requireValid(Number.isSafeInteger(n) && n >= min && n <= max);
}

function time(value: string) {
  text(value, 27);
  const ms = Date.parse(value);
  requireValid(Number.isFinite(ms) && new Date(ms).toISOString() === value);
  return ms;
}

function list(items: unknown[], min: number, max: number) {
  requireValid(Array.isArray(items) && items.length >= min && items.length <= max);
  requireValid(Object.keys(items).length === items.length);
}

function questions(items: QuizQuestion[]) {
  list(items, 1, 100);
  const ids = new Set<string>();
  for (const q of items) {
    fields(q, "id topicId level prompt options answer hint explanation origin");
    text(q.id);
    requireValid(!ids.has(q.id));
    ids.add(q.id);
    if (q.topicId !== null) text(q.topicId);
    integer(q.level, 1, 3);
    text(q.prompt, 4000);
    for (const s of [q.hint, q.explanation]) if (s !== null) text(s, 4000);
    list(q.options, 4, 4);
    for (const option of q.options) text(option, 2000);
    requireValid(new Set(q.options.map(s => s.trim().normalize().toLowerCase())).size === 4);
    integer(q.answer, 0, 3);
    const o = q.origin;
    if (o?.kind === "card") {
      fields(o, "kind entryId cardKey");
      text(o.entryId);
      text(o.cardKey);
    } else {
      fields(o, "kind noteId noteRevision passage");
      requireValid(o.kind === "note");
      text(o.noteId);
      integer(o.noteRevision, 1);
      text(o.passage, 8000);
    }
  }
}

export function validateQuiz(value: unknown): asserts value is Quiz {
  fields(value, "id subjectId title kind timer reveal questions createdAt updatedAt revision");
  const q = value as Quiz;
  text(q.id);
  text(q.subjectId);
  text(q.title);
  integer(q.revision, 1);
  requireValid(time(q.createdAt) <= time(q.updatedAt));
  requireValid(q.kind === "quiz" || q.kind === "exam");
  requireValid(q.reveal === "each" || q.reveal === "end");
  if (q.timer?.mode === "off") fields(q.timer, "mode");
  else {
    fields(q.timer, "mode seconds");
    requireValid(q.timer.mode === "total" || q.timer.mode === "question");
    integer(q.timer.seconds, 1, 86400);
  }
  if (q.kind === "exam") requireValid(q.timer.mode === "total" && q.reveal === "end");
  questions(q.questions);
}

export function rules(quiz: Quiz, mode: QuizAttempt["mode"]) {
  const retry = mode === "retry";
  return {
    timer: retry && quiz.kind === "exam" ? { mode: "off" as const } : quiz.timer,
    reveal: retry ? "each" as const : quiz.reveal,
    hints: quiz.kind !== "exam" || retry,
  };
}

// Validate against the original revision, allowing only order and option permutations.
export function validateAttempt(value: unknown, quiz: Quiz): asserts value is QuizAttempt {
  validateQuiz(quiz);
  fields(value, "id quizId quizRevision mode questions answers startedAt finishedAt elapsedMs");
  const a = value as QuizAttempt;
  text(a.id);
  requireValid(a.quizId === quiz.id && a.quizRevision === quiz.revision);
  requireValid(a.mode === "retry" || (a.mode === "full" && a.questions?.length === quiz.questions.length));
  questions(a.questions);
  list(a.answers, a.questions.length, a.questions.length);
  integer(a.elapsedMs);
  const start = time(a.startedAt);
  const done = a.finishedAt !== null;
  if (done) requireValid(time(a.finishedAt!) - start >= a.elapsedMs);
  const { timer, hints, reveal } = rules(quiz, a.mode);
  const limit = timer.mode === "off" ? Infinity : timer.seconds * 1000;
  if (timer.mode === "total") requireValid(a.elapsedMs < limit || (done && a.elapsedMs === limit));
  let sum = 0;
  for (const [i, q] of a.questions.entries()) {
    const source = quiz.questions.find(item => item.id === q.id);
    requireValid(source && source.options[source.answer] === q.options[q.answer] &&
      q.options.every(s => source.options.includes(s)) && source.prompt === q.prompt &&
      source.topicId === q.topicId && source.level === q.level && source.hint === q.hint &&
      source.explanation === q.explanation && source.origin.kind === q.origin.kind &&
      Object.entries(source.origin).every(([key, v]) => Reflect.get(q.origin, key) === v));
    const r = a.answers[i]!;
    fields(r, "questionId choice locked elapsedMs flagged hintUsed confidence");
    requireValid(r.questionId === q.id && typeof r.locked === "boolean" &&
      typeof r.flagged === "boolean" && typeof r.hintUsed === "boolean");
    requireValid(!r.hintUsed || (hints && q.hint !== null));
    requireValid([null, "sure", "unsure", "guess"].includes(r.confidence));
    if (r.choice !== null) integer(r.choice, 0, 3);
    integer(r.elapsedMs, 0, timer.mode === "question" ? limit : Number.MAX_SAFE_INTEGER);
    sum += r.elapsedMs;
    if (done || (timer.mode === "question" && r.elapsedMs === limit)) requireValid(r.locked);
    else if (r.locked) requireValid(reveal === "each" && r.choice !== null);
  }
  requireValid(sum === a.elapsedMs);
}
