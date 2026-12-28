import type { Quiz, QuizAttempt, QuizLevel } from "./contracts";
import { validateAttempt } from "./validation";

function counts() {
  return { right: 0, wrong: 0, unanswered: 0, percent: 0 };
}

function group<K>(map: Map<K, ReturnType<typeof counts>>, key: K) {
  const row = map.get(key) ?? counts();
  map.set(key, row);
  return row;
}

export function scoreAttempt(quiz: Quiz, attempt: QuizAttempt) {
  validateAttempt(attempt, quiz);
  if (!attempt.finishedAt) throw new Error("unfinished_attempt");
  const total = counts();
  const byTopic = new Map<string | null, ReturnType<typeof counts>>();
  const byLevel = new Map<QuizLevel, ReturnType<typeof counts>>();
  const timeMs = new Map<string, number>();
  const slowIds: string[] = [], missedIds: string[] = [];
  const average = attempt.elapsedMs / attempt.questions.length;
  for (const [i, q] of attempt.questions.entries()) {
    const { choice, elapsedMs } = attempt.answers[i]!;
    const outcome = choice === null ? "unanswered" : choice === q.answer ? "right" : "wrong";
    if (outcome !== "right") missedIds.push(q.id);
    timeMs.set(q.id, elapsedMs);
    if (elapsedMs > average) slowIds.push(q.id);
    for (const row of [total, group(byTopic, q.topicId), group(byLevel, q.level)]) {
      row[outcome]++;
      row.percent = Math.round(100 * row.right / (row.right + row.wrong + row.unanswered));
    }
  }
  return { ...total, byTopic, byLevel, timeMs, slowIds, missedIds };
}
