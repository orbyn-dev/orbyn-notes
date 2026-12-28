import type { Quiz } from "../quiz/contracts";
import { validateAttempt, validateQuiz } from "../quiz/validation";
import { LibraryCapacityError, type NotesLibrary, type QuizAction, type QuizInput,
  type QuizLibraryState, type SavedAttempt, type Subject } from "./contracts";
import { digest, touch } from "./materials";
import type { Command, SubjectContext } from "./subjects";
import { array, integer, invalid, jsonBytes, LIBRARY_LIMITS, object, token, uuid } from "./validation";

export const QUIZ_ACTIONS: QuizAction[] = [
  "quiz-create", "quiz-update", "quiz-delete", "attempt-save", "attempt-delete",
];

export class QuizStorageError extends Error {
  constructor(readonly code: "subject_missing" | "topic_missing" | "note_missing" | "quiz_missing" |
    "attempt_missing" | "attempt_finished" | "attempt_conflict" | "invalid_quiz") { super(code); }
}
function fail(code: QuizStorageError["code"]): never { throw new QuizStorageError(code); }

export function quizForAttempt({ quiz, attempt: a }: SavedAttempt): Quiz {
  return { ...quiz, id: a.quizId, revision: a.quizRevision, questions: a.questions,
    createdAt: a.startedAt, updatedAt: a.startedAt };
}

function checkAttempt(row: SavedAttempt, source: Quiz) {
  try { validateAttempt(row.attempt, source); } catch { fail("invalid_quiz"); }
  if (!Number.isSafeInteger(row.index) || !row.attempt.answers[row.index]) fail("invalid_quiz");
}
function checkTopics(quiz: Quiz, topics?: Set<string>) {
  if (!topics) fail("subject_missing");
  for (const q of quiz.questions)
    if (q.topicId !== null && !topics.has(q.topicId)) fail("topic_missing");
}
// Questions, start time, mode and IDs cannot change. Bound every mutable
// JSON scalar independently, including expanded ISO years and revision growth.
function growth(row: SavedAttempt) {
  const { attempt: a } = row;
  if (a.finishedAt !== null) return 0;
  const digits = (n: number) => String(Number.MAX_SAFE_INTEGER).length - String(n).length;
  const bool = (v: boolean) => v ? 1 : 0; // true -> false
  let extra = digits(row.revision) + digits(a.elapsedMs) + (29 - 4) +
    String(a.questions.length - 1).length - String(row.index).length;
  for (const r of a.answers) {
    extra += digits(r.elapsedMs) + bool(r.locked) + bool(r.flagged) + bool(r.hintUsed) +
      (r.choice === null ? 0 : 3) + ('"unsure"'.length - JSON.stringify(r.confidence).length);
  }
  return extra;
}

export function validateQuizzes(quizzes: unknown, attempts: unknown, subjects: Subject[]) {
  array(quizzes, LIBRARY_LIMITS.quizzes);
  array(attempts, LIBRARY_LIMITS.attempts);
  const encoded = JSON.stringify({ quizzes, attempts });
  const bytes = new TextEncoder().encode(encoded).length;
  if (bytes > LIBRARY_LIMITS.quizBytes || quizzes.some(q => jsonBytes(q) > LIBRARY_LIMITS.singleQuizBytes))
    throw new LibraryCapacityError();
  let reserve = 0;
  const active = new Map(subjects.filter(s => s.state === "active")
    .map(s => [s.id, new Set(s.topics.map(t => t.id))]));
  const current = new Map<string, Quiz>();
  const owners = new Map<string, string>(), ids = new Set<string>(), pending = new Set<string>();
  try {
    for (const q of quizzes) {
      validateQuiz(q);
      uuid(q.id);
      checkTopics(q, active.get(q.subjectId));
      if (owners.has(q.id)) invalid();
      owners.set(q.id, q.subjectId);
      current.set(q.id, q);
    }
    for (const item of attempts) {
      const row = object(item, ["quiz", "attempt", "index", "revision"]) as SavedAttempt;
      integer(row.revision, 1);
      object(row.quiz, ["subjectId", "title", "kind", "timer", "reveal"]);
      const source = quizForAttempt(row), a = row.attempt;
      uuid(source.id);
      const live = current.get(source.id);
      if (live && source.revision > live.revision) invalid();
      if (live && source.revision === live.revision) {
        object(source.timer, live.timer.mode === "off" ? ["mode"] : ["mode", "seconds"]);
        if (source.title !== live.title || source.kind !== live.kind || source.reveal !== live.reveal ||
            source.timer.mode !== live.timer.mode || (source.timer.mode !== "off" &&
              live.timer.mode !== "off" && source.timer.seconds !== live.timer.seconds)) invalid();
        checkAttempt(row, live);
      } else checkAttempt(row, source);
      checkTopics(source, active.get(source.subjectId));
      if (ids.has(a.id) || (owners.has(source.id) && owners.get(source.id) !== source.subjectId)) invalid();
      owners.set(source.id, source.subjectId);
      ids.add(a.id);
      if (a.finishedAt === null) {
        if (pending.has(source.id)) invalid();
        pending.add(source.id);
        reserve += growth(row);
      }
    }
  } catch { invalid(); }
  if (bytes + reserve > LIBRARY_LIMITS.quizBytes) throw new LibraryCapacityError();
  return { reserve, bytes, encoded, subjects: JSON.stringify(subjects) };
}

function existing(ctx: SubjectContext): QuizLibraryState {
  return ctx.library && "quizzes" in ctx.library ? ctx.library : fail("quiz_missing");
}
function put(ctx: SubjectContext, fields: QuizInput, id?: string) {
  const state = ctx.library!;
  if (!("subjects" in state)) fail("subject_missing");
  const subject = state.subjects.find(s => s.id === fields.subjectId && s.state === "active");
  const prev = id ? existing(ctx).quizzes.find(q => q.id === id) : undefined;
  if (id && (!prev || prev.subjectId !== fields.subjectId)) fail("quiz_missing");
  object(fields, ["subjectId", "title", "kind", "timer", "reveal", "questions"]);
  const now = new Date().toISOString();
  const quiz = { ...fields, id: id ?? crypto.randomUUID(), revision: prev?.revision ?? 1,
    createdAt: prev?.createdAt ?? now, updatedAt: prev?.updatedAt ?? now };
  if (prev) touch(quiz);
  try { validateQuiz(quiz); } catch { fail("invalid_quiz"); }
  checkTopics(quiz, subject && new Set(subject.topics.map(t => t.id)));
  const filed = new Set(state.memberships.filter(m => m.subjectId === quiz.subjectId).map(m => m.noteId));
  for (const { origin } of quiz.questions)
    if (origin.kind === "note" && !filed.has(origin.noteId) &&
        !prev?.questions.some(q => q.origin.kind === "note" && q.origin.noteId === origin.noteId &&
          q.origin.noteRevision === origin.noteRevision && q.origin.passage === origin.passage))
      fail("note_missing");
  const next: QuizLibraryState = "quizzes" in state ? state :
    { ...state, version: 6, materials: "materials" in state ? state.materials : [], quizzes: [], attempts: [] };
  if (prev) Object.assign(prev, quiz);
  else {
    if (next.quizzes.length >= LIBRARY_LIMITS.quizzes) throw new LibraryCapacityError();
    next.quizzes.push(quiz);
  }
  ctx.library = next;
  return { type: "quiz" as const, quizId: quiz.id };
}

export function quizOperations(command: Command): Pick<NotesLibrary,
  "createQuiz" | "updateQuiz" | "deleteQuiz" | "saveAttempt" | "deleteAttempt"> {
  const hash = (args: unknown[]) => digest(args, LIBRARY_LIMITS.quizBytes);
  return {
    async createQuiz(input, expected, op) {
      const fields = structuredClone(input), guard = token(expected);
      return command("quiz-create", await hash([fields, guard]), op, guard, ctx => put(ctx, fields));
    },
    async updateQuiz(id, input, expected, op) {
      uuid(id);
      const fields = structuredClone(input), guard = token(expected);
      return command("quiz-update", await hash([id, fields, guard]), op, guard, ctx => put(ctx, fields, id));
    },
    async deleteQuiz(id, expected, op) {
      uuid(id);
      const guard = token(expected);
      return command("quiz-delete", await hash([id, guard]), op, guard, ctx => {
        const rows = existing(ctx).quizzes, pos = rows.findIndex(q => q.id === id);
        if (pos < 0) fail("quiz_missing");
        rows.splice(pos, 1);
        return { type: "quiz", quizId: id };
      });
    },
    async saveAttempt(input, index, attemptRevision, expected, op) {
      if (attemptRevision !== null && !Number.isFinite(attemptRevision))
        fail("attempt_conflict");
      const attempt = structuredClone(input), guard = token(expected);
      return command("attempt-save", await hash([attempt, index, attemptRevision, guard]), op, guard, ctx => {
        if ((!ctx.library || !("quizzes" in ctx.library)) && attemptRevision !== null) fail("attempt_missing");
        const { quizzes, attempts } = existing(ctx);
        const old = attempts.find(r => r.attempt.id === attempt.id);
        if (!old && attemptRevision !== null) fail("attempt_missing");
        if (old && old.revision !== attemptRevision) fail("attempt_conflict");
        if (old && old.attempt.finishedAt !== null) fail("attempt_finished");
        const source = old ? quizForAttempt(old) : quizzes.find(q => q.id === attempt.quizId);
        if (!source) fail("quiz_missing");
        const { subjectId, title, kind, timer, reveal } = source;
        const row = { revision: (old?.revision ?? 0) + 1, attempt, index, quiz: { subjectId, title, kind, timer, reveal } };
        // Topic deletion can clear stored IDs while this attempt is open elsewhere.
        if (old && Array.isArray(attempt.questions)) {
          const topics = new Map(old.attempt.questions.map(q => [q.id, q.topicId]));
          for (const question of attempt.questions) {
            const topicId = topics.get(question?.id);
            if (topicId !== undefined) question.topicId = topicId;
          }
        }
        checkAttempt(row, source);
        if (old) {
          if (attempt.mode !== old.attempt.mode || attempt.startedAt !== old.attempt.startedAt ||
              attempt.questions.length !== source.questions.length || source.questions.some((q, i) =>
                q.id !== attempt.questions[i]!.id || q.options.some((s, j) => s !== attempt.questions[i]!.options[j])))
            fail("attempt_conflict");
          Object.assign(old, row);
        } else {
          if (!attempt.finishedAt && attempts.some(r => r.attempt.quizId === source.id && !r.attempt.finishedAt))
            fail("attempt_conflict");
          if (attempts.length >= LIBRARY_LIMITS.attempts) throw new LibraryCapacityError();
          attempts.push(row);
        }
        return { type: "metadata" };
      });
    },
    async deleteAttempt(id, expected, op) {
      const guard = token(expected);
      return command("attempt-delete", await hash([id, guard]), op, guard, ctx => {
        const rows = ctx.library && "quizzes" in ctx.library ? ctx.library.attempts : [];
        const pos = rows.findIndex(r => r.attempt.id === id);
        if (pos < 0) fail("attempt_missing");
        rows.splice(pos, 1);
        return { type: "metadata" };
      });
    },
  };
}
