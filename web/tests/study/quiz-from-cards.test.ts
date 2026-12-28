import { expect, it } from "vitest";
import { questionFromCard } from "../../src/quiz/fromCards";
import type { QuizCard } from "../../src/quiz/source";
import { initialSchedule } from "../../src/study/scheduler";

function basic(id: string, topicId = "t", subjectId = "s"): QuizCard {
  return {
    subjectId, topicId,
    card: { id, entryId: id, key: "basic:forward", revision: 1, schedule: initialSchedule(new Date(0)) },
    entry: {
      id, deckId: "deck", revision: 1, tags: [], type: "basic", front: "Prompt", back: id,
      source: { noteId: id, noteRevision: 1, quote: id },
    },
  };
}

it("prefers same-topic alternatives and refuses duplicates and foreign backs", () => {
  const cards = [basic(" A "), basic("b"), basic("B"), basic("x", "t", "other"), basic("c", "u")];
  const make = () => questionFromCard(basic("a"), "q", 1, { cards }, () => 0);
  expect(make()).toEqual({ ok: false, reason: "not-enough-distinct-answers", missing: 1 });
  cards.push(basic("d"), basic("e"));
  const result = make();
  if (!result.ok) throw new Error(result.reason);
  expect(result.question.options.slice().sort()).toEqual(["a", "b", "d", "e"]);
  expect(result.question.options[result.question.answer]).toBe("a");
});

it("uses rendered reverse and cloze sides with supplied alternatives", () => {
  const target = basic("Paris");
  const make = () => {
    const result = questionFromCard(target, "q", 2, { wrongAnswers: ["x", "y", "z"] }, () => 0);
    if (!result.ok) throw new Error(result.reason);
    const q = result.question;
    return [q.prompt, q.options[q.answer], q.origin];
  };
  target.entry = { ...target.entry, type: "reversed", front: "France", back: "Paris" };
  target.card.key = "reversed:reverse";
  expect(make()).toEqual(["Paris", "France", expect.objectContaining({ cardKey: "reversed:reverse" })]);
  target.entry = { ...target.entry, type: "cloze", text: "{{a}}!", blanks: [{ id: "a", answer: "Paris" }] };
  target.card.key = "cloze:a";
  expect(make()).toEqual(["[...]!", "Paris!", expect.objectContaining({ cardKey: "cloze:a" })]);
});
