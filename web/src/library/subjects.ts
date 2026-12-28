import { detachNotes, touch } from "./materials";
import type { Note } from "../domain/contracts";
import {
  LibraryCapacityError,
  type LibraryMutationResult,
  type LibraryOperationReceipt,
  type LibraryState,
  type LibraryToken,
  type NotesLibrary,
  type Subject,
  type SubjectAction,
  type SubjectColor,
  type SubjectInput,
  type SubjectLibraryState,
  type QuizAction,
  type MaterialAction,
  type Topic,
} from "./contracts";
import {
  LIBRARY_LIMITS,
  integer,
  invalid,
  noteId,
  object,
  text,
  timestamp,
  token,
  uuid,
} from "./validation";

export const SUBJECT_COLORS: readonly SubjectColor[] = [
  "green",
  "blue",
  "purple",
];
export const SUBJECT_ACTIONS: readonly SubjectAction[] = [
  "subject-create",
  "subject-update",
  "subject-delete",
  "subject-assign",
  "topic-create",
  "topic-rename",
  "topic-delete",
];

export function isExamDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    return false;
  const time = Date.parse(value + "T00:00:00.000Z");
  // Rejects days such as 30 February, which Date would roll over.
  return Number.isFinite(time) && new Date(time).toISOString().startsWith(value);
}

function list(value: unknown, max: number): unknown[] {
  if (!Array.isArray(value)) invalid();
  if (value.length > max) throw new LibraryCapacityError();
  return value;
}

function storedName(value: unknown): string {
  text(value, 100);
  if (!value || value !== value.trim()) invalid();
  return value;
}

export function validateSubjects(
  subjects: unknown,
  memberships: unknown,
  notes: ReadonlyMap<string, Note>,
): Set<string> {
  const ids = new Set<string>(),
    names = new Set<string>(),
    topicIds = new Set<string>(),
    topicsOfActive = new Map<string, Set<string>>();
  for (const item of list(subjects, LIBRARY_LIMITS.subjects)) {
    const row = object(item, [
      "id",
      "name",
      "color",
      "examDate",
      "topics",
      "order",
      "revision",
      "createdAt",
      "updatedAt",
      "state",
    ]);
    uuid(row.id);
    const name = storedName(row.name);
    if (!SUBJECT_COLORS.includes(row.color as SubjectColor)) invalid();
    if (row.examDate !== null && !isExamDate(row.examDate)) invalid();
    integer(row.order);
    integer(row.revision, 1);
    timestamp(row.createdAt);
    timestamp(row.updatedAt);
    if (
      ids.has(row.id) ||
      Date.parse(row.updatedAt) < Date.parse(row.createdAt) ||
      (row.state !== "active" && row.state !== "deleted")
    )
      invalid();
    ids.add(row.id);
    const topics = new Set<string>();
    const topicNames = new Set<string>();
    for (const entry of list(row.topics, LIBRARY_LIMITS.topics)) {
      const topic = object(entry, ["id", "name"]);
      uuid(topic.id);
      const topicName = storedName(topic.name);
      if (topicIds.has(topic.id) || topicNames.has(topicName)) invalid();
      topicNames.add(topicName);
      topicIds.add(topic.id);
      topics.add(topic.id);
    }
    if (row.state === "active") {
      if (names.has(name)) invalid();
      names.add(name);
      topicsOfActive.set(row.id, topics);
    }
  }
  const filed = new Set<string>();
  for (const item of list(memberships, LIBRARY_LIMITS.notes)) {
    const row = object(item, ["noteId", "subjectId", "topicId"]);
    if (
      typeof row.noteId !== "string" ||
      !notes.has(row.noteId) ||
      filed.has(row.noteId)
    )
      invalid();
    filed.add(row.noteId);
    const topics = topicsOfActive.get(row.subjectId as string);
    if (!topics || (row.topicId !== null && !topics.has(row.topicId as string)))
      invalid();
  }
  return ids;
}

type Result = LibraryOperationReceipt["result"];
export type SubjectContext = {
  notes: Note[];
  library: LibraryState | null;
  skipWrite: boolean;
};
export type Command = (
  kind: SubjectAction | MaterialAction | QuizAction,
  args: unknown[],
  operationId: string,
  expected: LibraryToken,
  effect: (ctx: SubjectContext) => Result,
) => Promise<LibraryMutationResult>;

// The first subject is the only write that moves a library to version 4. Version
// 2 documents were read under the plain policy, so they hold no note links.
function upgrade(ctx: SubjectContext) {
  const state = ctx.library!;
  if ("subjects" in state) return state;
  const next: SubjectLibraryState = {
    ...state,
    version: 4,
    noteLinks: state.version === 3 ? state.noteLinks : [],
    subjects: [],
    memberships: [],
  };
  ctx.library = next;
  return next;
}
export function activeSubject(ctx: SubjectContext, id: string) {
  const state = ctx.library!;
  if ("subjects" in state) {
    const subject = state.subjects.find(
      (row) => row.id === id && row.state === "active",
    );
    if (subject) return { state, subject };
  }
  throw new Error("subject_missing: This subject is unavailable.");
}
export function findTopic(subject: Subject, id: string): Topic {
  const topic = subject.topics.find((row) => row.id === id);
  if (!topic) throw new Error("topic_missing: This topic is unavailable.");
  return topic;
}
function revise(subject: Subject) {
  subject.revision++;
  // A clock set backwards must not leave updatedAt before createdAt.
  subject.updatedAt = new Date(
    Math.max(Date.now(), Date.parse(subject.createdAt)),
  ).toISOString();
  return { type: "subject" as const, subjectId: subject.id, topicId: null };
}
function checkedName(value: unknown, kind: "subject" | "topic"): string {
  text(value, 100);
  const name = value.trim();
  if (!name)
    throw new Error(`${kind}_name_invalid: Enter a ${kind} name.`);
  return name;
}
function checkedInput(input: SubjectInput): SubjectInput {
  const row = object(input, ["name", "color", "examDate"]);
  const name = checkedName(row.name, "subject");
  if (!SUBJECT_COLORS.includes(row.color as SubjectColor)) invalid();
  if (row.examDate !== null && !isExamDate(row.examDate)) invalid();
  return {
    name,
    color: row.color as SubjectColor,
    examDate: row.examDate as string | null,
  };
}
function assertNameFree(subjects: Subject[], name: string, ownId?: string) {
  if (
    subjects.some(
      (row) => row.id !== ownId && row.state === "active" && row.name === name,
    )
  )
    throw new Error("subject_name_conflict: This subject already exists.");
}

function assertTopicNameFree(subject: Subject, name: string, ownId?: string) {
  if (subject.topics.some((row) => row.id !== ownId && row.name === name))
    throw new Error("topic_name_conflict: This topic already exists.");
}

export function subjectResult(
  state: LibraryState,
  result: Result,
): { subject: Subject | null; topic: Topic | null } {
  const subject =
    "subjects" in state && result.type === "subject"
      ? state.subjects.find((row) => row.id === result.subjectId)
      : undefined;
  const topic =
    result.type === "subject"
      ? subject?.topics.find((row) => row.id === result.topicId)
      : undefined;
  return structuredClone({ subject: subject ?? null, topic: topic ?? null });
}

export function subjectOperations(
  command: Command,
): Pick<
  NotesLibrary,
  | "createSubject"
  | "updateSubject"
  | "deleteSubject"
  | "createTopic"
  | "renameTopic"
  | "deleteTopic"
  | "setNoteSubject"
> {
  return {
    createSubject: async (input, expectedInput, operationId) => {
      const checked = checkedInput(input),
        expected = token(expectedInput);
      return command(
        "subject-create",
        [checked, expected],
        operationId,
        expected,
        (ctx) => {
          const state = upgrade(ctx);
          assertNameFree(state.subjects, checked.name);
          if (state.subjects.length >= LIBRARY_LIMITS.subjects)
            throw new LibraryCapacityError();
          const now = new Date().toISOString();
          const subject: Subject = {
            id: crypto.randomUUID(),
            ...checked,
            topics: [],
            // Records are never removed, so this stays unique.
            order: state.subjects.length,
            revision: 1,
            createdAt: now,
            updatedAt: now,
            state: "active",
          };
          state.subjects.push(subject);
          return { type: "subject", subjectId: subject.id, topicId: null };
        },
      );
    },
    updateSubject: async (id, input, expectedInput, operationId) => {
      uuid(id);
      const checked = checkedInput(input),
        expected = token(expectedInput);
      return command(
        "subject-update",
        [id, checked, expected],
        operationId,
        expected,
        (ctx) => {
          const { state, subject } = activeSubject(ctx, id);
          assertNameFree(state.subjects, checked.name, id);
          Object.assign(subject, checked);
          return revise(subject);
        },
      );
    },
    deleteSubject: async (id, expectedInput, operationId) => {
      uuid(id);
      const expected = token(expectedInput);
      return command(
        "subject-delete",
        [id, expected],
        operationId,
        expected,
        (ctx) => {
          const { state, subject } = activeSubject(ctx, id);
          subject.state = "deleted";
          state.memberships = state.memberships.filter(
            (row) => row.subjectId !== id,
          );
          const result = revise(subject);
          if (!("materials" in state)) return result;
          let count = state.materials.length;
          state.materials = state.materials.filter(m => m.subjectId !== id);
          if (state.version === 6) {
            count += state.quizzes.length + state.attempts.length;
            state.quizzes = state.quizzes.filter(q => q.subjectId !== id);
            state.attempts = state.attempts.filter(a => a.quiz.subjectId !== id);
            count -= state.quizzes.length + state.attempts.length;
          }
          return { ...result, removedCount: count - state.materials.length };
        },
      );
    },
    createTopic: async (subjectId, inputName, expectedInput, operationId) => {
      uuid(subjectId);
      const name = checkedName(inputName, "topic"),
        expected = token(expectedInput);
      return command(
        "topic-create",
        [subjectId, name, expected],
        operationId,
        expected,
        (ctx) => {
          const { subject } = activeSubject(ctx, subjectId);
          assertTopicNameFree(subject, name);
          if (subject.topics.length >= LIBRARY_LIMITS.topics)
            throw new LibraryCapacityError();
          const topic = { id: crypto.randomUUID(), name };
          subject.topics.push(topic);
          revise(subject);
          return { type: "subject", subjectId, topicId: topic.id };
        },
      );
    },
    renameTopic: async (
      subjectId,
      topicId,
      inputName,
      expectedInput,
      operationId,
    ) => {
      uuid(subjectId);
      uuid(topicId);
      const name = checkedName(inputName, "topic"),
        expected = token(expectedInput);
      return command(
        "topic-rename",
        [subjectId, topicId, name, expected],
        operationId,
        expected,
        (ctx) => {
          const { subject } = activeSubject(ctx, subjectId);
          const topic = findTopic(subject, topicId);
          assertTopicNameFree(subject, name, topicId);
          topic.name = name;
          revise(subject);
          return { type: "subject", subjectId, topicId };
        },
      );
    },
    deleteTopic: async (subjectId, topicId, expectedInput, operationId) => {
      uuid(subjectId);
      uuid(topicId);
      const expected = token(expectedInput);
      return command(
        "topic-delete",
        [subjectId, topicId, expected],
        operationId,
        expected,
        (ctx) => {
          const { state, subject } = activeSubject(ctx, subjectId);
          findTopic(subject, topicId);
          subject.topics = subject.topics.filter((row) => row.id !== topicId);
          if ("materials" in state)
            for (const m of state.materials)
              if (m.topicId === topicId) {
                m.topicId = null;
                touch(m);
              }
          if (state.version === 6) {
            for (const quiz of state.quizzes) {
              if (quiz.questions.some(q => q.topicId === topicId)) touch(quiz);
              for (const q of quiz.questions) if (q.topicId === topicId) q.topicId = null;
            }
            for (const { attempt } of state.attempts)
              for (const q of attempt.questions) if (q.topicId === topicId) q.topicId = null;
          }
          for (const row of state.memberships)
            if (row.topicId === topicId) row.topicId = null;
          return revise(subject);
        },
      );
    },
    setNoteSubject: async (id, input, expectedInput, operationId) => {
      noteId(id);
      let target: typeof input = null;
      if (input !== null) {
        const { subjectId, topicId } = object(input, ["subjectId", "topicId"]);
        uuid(subjectId);
        if (topicId !== null) uuid(topicId);
        target = { subjectId, topicId };
      }
      const expected = token(expectedInput);
      return command(
        "subject-assign",
        [id, target, expected],
        operationId,
        expected,
        (ctx) => {
          if (!ctx.notes.some((note) => note.id === id))
            throw new Error("note_missing: This note no longer exists.");
          if (target) {
            const { subject } = activeSubject(ctx, target.subjectId);
            if (target.topicId !== null) findTopic(subject, target.topicId);
          }
          const state = ctx.library!;
          if ("subjects" in state) {
            state.memberships = state.memberships.filter(
              (row) => row.noteId !== id,
            );
            if ("materials" in state) detachNotes(state.materials, new Set([id]), target?.subjectId);
            if (target) state.memberships.push({ noteId: id, ...target });
          } else {
            // Versions 1–3 have nothing to clear, so no receipt remembers the operation ID.
            ctx.skipWrite = true;
          }
          return { type: "metadata" };
        },
      );
    },
  };
}
