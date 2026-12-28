import { cardText } from "../study/model";
import type { QuizLevel, QuizQuestion } from "./contracts";
import type { QuizCard } from "./source";

type Answers = { wrongAnswers: readonly string[] } | { cards: readonly QuizCard[] };
type Result =
  | { ok: true; question: QuizQuestion }
  | { ok: false; reason: "not-enough-distinct-answers"; missing: number };

function* alternatives(target: QuizCard, answers: Answers) {
  if ("wrongAnswers" in answers) {
    yield* answers.wrongAnswers;
    return;
  }
  // Only pass cards included in the approved source list.
  for (const sameTopic of [true, false]) {
    for (const other of answers.cards) {
      if (other.subjectId !== target.subjectId || other.card.id === target.card.id) continue;
      if ((other.topicId === target.topicId) !== sameTopic) continue;
      yield cardText(other.entry, other.card.key).back;
    }
  }
}

const folded = (text: string) => text.trim().normalize().toUpperCase().toLowerCase();

export function questionFromCard(
  target: QuizCard,
  id: string,
  level: QuizLevel,
  answers: Answers,
  random: () => number,
): Result {
  const { entry, card, topicId } = target;
  const { front, back } = cardText(entry, card.key);
  const options = [back];
  const seen = new Set([folded(back)]);
  for (const answer of alternatives(target, answers)) {
    const key = folded(answer);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    options.push(answer);
    if (options.length === 4) break;
  }
  if (options.length < 4)
    return { ok: false, reason: "not-enough-distinct-answers", missing: 4 - options.length };
  for (let i = options.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [options[i], options[j]] = [options[j]!, options[i]!];
  }
  return {
    ok: true,
    question: {
      id, topicId, level, prompt: front, options, answer: options.indexOf(back),
      hint: null, explanation: null,
      origin: { kind: "card", entryId: entry.id, cardKey: card.key },
    },
  };
}
