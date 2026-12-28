import type { Note } from "../domain/contracts";
import { LibraryCapacityError, type SubjectColor } from "./contracts";
import {
  LIBRARY_LIMITS,
  integer,
  invalid,
  object,
  text,
  timestamp,
  uuid,
} from "./validation";

export const SUBJECT_COLORS: readonly SubjectColor[] = [
  "green",
  "blue",
  "purple",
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
): void {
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
    for (const entry of list(row.topics, LIBRARY_LIMITS.topics)) {
      const topic = object(entry, ["id", "name"]);
      uuid(topic.id);
      storedName(topic.name);
      if (topicIds.has(topic.id)) invalid();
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
}
