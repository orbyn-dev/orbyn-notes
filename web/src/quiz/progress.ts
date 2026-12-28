import type { StudyState } from "../collections/contracts";
import type { LibrarySnapshot, Subject } from "../library/contracts";
import type { Quiz, QuizAttempt, QuizQuestion } from "./contracts";
import { resolveQuizSource } from "./source";

// Preserve ownership when a saved quiz disappears. Never infer it from a
// source note's current membership, which can change between attempts.
export type StudyAttempt = QuizAttempt & { subjectId?: string };
export type ProgressInput = {
  library: Pick<LibrarySnapshot, "subjects" | "memberships" | "notes" | "token">;
  study: StudyState;
  quizzes: readonly Quiz[];
  attempts: readonly StudyAttempt[];
  now: Date;
};

function score(attempt: StudyAttempt, quiz?: Quiz) {
  const answers = new Map(attempt.answers.map(a => [a.questionId, a.choice]));
  const missed = attempt.questions.filter(q => answers.get(q.id) !== q.answer);
  const blank = missed.filter(q => answers.get(q.id) == null).length;
  const total = attempt.questions.length, right = total - missed.length;
  return { attempt, quiz, missed, blank, total, right, date: new Date(attempt.finishedAt!),
    percent: Math.round(100 * right / (total || 1)) };
}

// Partition once so All subjects does not rescan the entire library for every subject.
type Partition = Pick<StudyState, "entries" | "cards"> & Pick<LibrarySnapshot, "notes" | "memberships">;
function partitionSources({ library, study }: ProgressInput) {
  const groups = new Map<string, Partition>();
  const notes = new Map<string, Partition>(), entries = new Map<string, Partition>();
  for (const m of library.memberships) {
    if (!groups.has(m.subjectId)) groups.set(m.subjectId, { notes: [], memberships: [], entries: [], cards: [] });
    const group = groups.get(m.subjectId)!;
    group.memberships.push(m);
    notes.set(m.noteId, group);
  }
  for (const n of library.notes) notes.get(n.id)?.notes.push(n);
  for (const e of study.entries) {
    const group = e.source && notes.get(e.source.noteId);
    if (group) { group.entries.push(e); entries.set(e.id, group); }
  }
  for (const c of study.cards) entries.get(c.entryId)?.cards.push(c);
  return groups;
}

function summarize(subject: Subject, quizzes: Quiz[], attempts: StudyAttempt[], input: ProgressInput, partition?: Partition) {
  const saved = new Map(quizzes.map(q => [q.id, q]));
  const cards = partition ? resolveQuizSource(
    { ...input.library, subjects: [subject], notes: partition.notes, memberships: partition.memberships },
    { ...input.study, entries: partition.entries, cards: partition.cards }, subject.id,
    { kind: "cards", cardIds: partition.cards.map(c => c.id) },
  ).cards : [];
  const due = cards.filter(c => Date.parse(c.card.schedule.due) <= +input.now);
  const topics = new Map(subject.topics.map(t => [t.id, { ...t, due: 0, right: 0, total: 0, attempts: 0 }]));
  for (const c of due) if (c.topicId) topics.get(c.topicId)!.due++;

  const results = attempts.filter(a => a.finishedAt !== null)
    .map(a => score(a, saved.get(a.quizId))).sort((a, b) => +b.date - +a.date);
  const scores = results.filter(r => r.attempt.mode === "full").reverse();
  const stats = new Map<string, { question: QuizQuestion; misses: number; seen: number; last: Date }>();
  const pending = new Map<string, typeof results[number]>();
  for (const result of [...results].reverse()) {
    const { attempt, missed, date } = result;
    const counted = new Set<string>();
    const wrong = new Set(missed);
    for (const q of attempt.questions) {
      const key = JSON.stringify([attempt.quizId, q.id]);
      const stat = stats.get(key) ?? { question: q, misses: 0, seen: 0, last: date };
      stat.seen++;
      pending.delete(key);
      if (wrong.has(q)) {
        stat.misses++;
        stat.last = date;
        stat.question = q;
        if (attempt.mode === "full") pending.set(key, result);
      }
      stats.set(key, stat);
      const topic = q.topicId && topics.get(q.topicId);
      if (!topic || attempt.mode !== "full") continue;
      topic.total++;
      if (!wrong.has(q)) topic.right++;
      if (!counted.has(topic.id)) topic.attempts++;
      counted.add(topic.id);
    }
  }
  const byTopic = [...topics.values()];
  const weak = byTopic.filter(t => t.total >= 3 && t.right / t.total < .7);
  const repeated = [...stats.values()].filter(s => s.misses >= 2).sort((a,b) => +b.last - +a.last);
  const outstanding = scores.slice().reverse().map(result => ({
    result, questions: result.missed.filter(q => pending.get(JSON.stringify([result.attempt.quizId, q.id])) === result),
  })).filter(row => row.questions.length);
  const rows = quizzes.map(quiz => ({
    quiz, last: results.find(r => r.quiz === quiz && r.attempt.mode === "full"),
    open: attempts.filter(a => a.quizId === quiz.id && !a.finishedAt)
      .sort((a,b) => Date.parse(b.startedAt) - Date.parse(a.startedAt))[0],
  }));
  return { subject, rows, due, cards, byTopic, results, scores, weak, repeated, outstanding };
}

export function studyProgress(input: ProgressInput, subjectId: string | null = null) {
  const partitions = partitionSources(input);
  const owners = new Map(input.quizzes.map(q => [q.id, q.subjectId]));
  const grouped = new Map<string, StudyAttempt[]>();
  for (const a of input.attempts) {
    const id = owners.get(a.quizId) ?? a.subjectId;
    if (!id || (a.subjectId && a.subjectId !== id)) continue;
    if (!grouped.has(id)) grouped.set(id, []);
    grouped.get(id)!.push(a);
  }
  return input.library.subjects.filter(s => s.state === "active" && (subjectId === null || s.id === subjectId))
    .sort((a,b) => a.order - b.order)
    .map(s => summarize(s, input.quizzes.filter(q => q.subjectId === s.id), grouped.get(s.id) ?? [], input, partitions.get(s.id)));
}
