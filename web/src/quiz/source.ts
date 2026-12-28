import type { ReviewCard, StudyEntry, StudyState } from "../collections/contracts";
import type { Note } from "../domain/contracts";
import type { LibrarySnapshot } from "../library/contracts";
import { isExamDate } from "../library/subjects";
import { studyDay } from "../study/scheduler";

export type QuizChoice =
  | { kind: "topics"; topicIds: readonly string[] }
  | { kind: "notes"; noteIds: readonly string[] }
  | { kind: "dates"; from: string; through: string; timeZone: string }
  | { kind: "due"; at: Date }
  | { kind: "cards"; cardIds: readonly string[] };

export type QuizCard = {
  subjectId: string;
  topicId: string | null;
  card: ReviewCard;
  entry: StudyEntry;
};

export type QuizSource = {
  notes: Note[];
  cards: QuizCard[];
  missingSourceCount: number;
};

/** Card choices authorize only cards. Membership lookup never adds note bodies. */
export function resolveQuizSource(
  library: Pick<LibrarySnapshot, "subjects" | "memberships" | "notes" | "token">,
  study: StudyState,
  subjectId: string,
  choice: QuizChoice,
): QuizSource {
  const result: QuizSource = { notes: [], cards: [], missingSourceCount: 0 };
  const subject = library.subjects.find(s => s.id === subjectId && s.state === "active");
  if (!subject) return result;
  const topics = new Set(subject.topics.map(t => t.id));
  const filed = new Map<string, string | null>();
  for (const row of library.memberships) {
    if (row.subjectId === subjectId && (row.topicId === null || topics.has(row.topicId)))
      filed.set(row.noteId, row.topicId);
  }
  const live = library.notes.filter(n => n.trashedAt === null && filed.has(n.id));
  switch (choice.kind) {
    case "topics": {
      const selected = new Set(choice.topicIds);
      result.notes = live.filter(n => {
        const topic = filed.get(n.id);
        return topic != null && selected.has(topic);
      });
      return result;
    }
    case "notes": {
      const selected = new Set(choice.noteIds);
      result.notes = live.filter(n => selected.has(n.id));
      return result;
    }
    case "dates":
      if (!isExamDate(choice.from) || !isExamDate(choice.through) || choice.from > choice.through)
        throw new Error("Choose a valid date range.");
      result.notes = live.filter(n => {
        const day = studyDay(new Date(n.createdAt), choice.timeZone, 0);
        return choice.from <= day && day <= choice.through;
      });
      return result;
  }

  const selected = new Set(choice.kind === "cards" ? choice.cardIds : []);
  const entries = new Map(study.entries.map(e => [e.id, e]));
  const existing = new Set(library.notes.map(n => n.id));
  const allowed = new Set(live.map(n => n.id));
  for (const card of study.cards) {
    // Due by schedule, independent of other subjects' daily admission limits.
    if (choice.kind === "due" ? !(Date.parse(card.schedule.due) <= +choice.at) : !selected.has(card.id))
      continue;
    const entry = entries.get(card.entryId);
    const source = entry?.source;
    if (!entry || !source || !existing.has(source.noteId)) {
      result.missingSourceCount++;
      continue;
    }
    if (!allowed.has(source.noteId)) continue;
    if ("libraryEpoch" in source && source.libraryEpoch !== library.token.epoch) continue;
    result.cards.push({ subjectId, topicId: filed.get(source.noteId)!, entry, card });
  }
  return result;
}
