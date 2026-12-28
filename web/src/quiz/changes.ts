import type { Quiz, QuizQuestion } from "./contracts";

type Draft = Pick<Quiz, "subjectId" | "questions">;
export type QuizEdit =
  | { kind: "harder" | "easier" | "remove"; id: string }
  | { kind: "replace"; id: string; replacementId: string }
  | { kind: "reorder"; ids: readonly string[] }
  | { kind: "count"; count: number };

export type QuizChange = { before: Draft; after: Draft };

function byId(questions: QuizQuestion[]) {
  const index = new Map(questions.map(q => [q.id, q]));
  if (index.size !== questions.length) throw new Error("Duplicate question.");
  return index;
}

/** Pool order expresses preference. Discard by keeping the original draft. */
export function proposeQuizChange(draft: Draft, edit: QuizEdit, pool?: Draft): QuizChange {
  if (pool && pool.subjectId !== draft.subjectId) throw new Error("Different subject.");
  const current = byId(draft.questions);
  const available = byId(pool?.questions ?? []);
  for (const id of current.keys()) available.delete(id);
  let questions = draft.questions.slice();
  if (edit.kind === "count") {
    if (!Number.isSafeInteger(edit.count) || edit.count < 0 ||
        edit.count > questions.length + available.size)
      throw new Error("Question count unavailable.");
    if (edit.count < questions.length) questions.length = edit.count;
    else for (const question of available.values()) {
      if (questions.length === edit.count) break;
      questions.push(question);
    }
  } else if (edit.kind === "reorder") {
    if (edit.ids.length !== current.size || new Set(edit.ids).size !== current.size)
      throw new Error("Include every question once.");
    questions = edit.ids.map(id => {
      const question = current.get(id);
      if (!question) throw new Error("Unknown question.");
      return question;
    });
  } else {
    const original = current.get(edit.id);
    if (!original) throw new Error("Unknown question.");
    const index = questions.indexOf(original);
    if (edit.kind === "remove") questions.splice(index, 1);
    else {
      const replacement = edit.kind === "replace"
        ? available.get(edit.replacementId)
        : [...available.values()].find(q => edit.kind === "harder"
          ? q.level > original.level : q.level < original.level);
      if (!replacement) throw new Error("No matching replacement question.");
      questions[index] = replacement;
    }
  }
  const subjectId = draft.subjectId;
  return {
    before: structuredClone({ subjectId, questions: draft.questions }),
    after: structuredClone({ subjectId, questions }),
  };
}

export function applyQuizChange(change: QuizChange): Draft {
  return structuredClone(change.after);
}

export function undoQuizChange(change: QuizChange): Draft {
  return structuredClone(change.before);
}
