import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { emptyStudy } from "../../src/collections/validation";
import type { LibrarySnapshot } from "../../src/library/contracts";
import { initialSchedule } from "../../src/study/scheduler";
import { QuizBuilder, type QuizBuilderProps } from "../../src/ui/QuizBuilder";
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute("open"); };
});
function setup(n: number, long = false, topics = false) {
  const now = new Date("2026-10-03T14:00Z"), time = now.toISOString();
  const study = emptyStudy();
  const library: LibrarySnapshot = {
    token: { epoch: "epoch", revision: 1 }, metadata: [], tags: [], preferences: { sort: "title" },
    subjects: ["one", "two"].map(id => ({
      id, name: id, state: "active", color: "blue", order: 0, revision: 1,
      examDate: null, createdAt: time, updatedAt: time, topics: [],
    })),
    memberships: [], materials: [], quizzes: [], attempts: [], notes: [],
  };
  for (let i = 0; i <= n; i++) {
    const id = i === n ? "foreign" : String(i);
    library.memberships.push({ noteId: id, subjectId: i === n ? "two" : "one", topicId: null });
    library.notes.push({ id, title: id, tags: [], document: { type: "doc", content: [] },
      revision: 1, createdAt: time, updatedAt: time, trashedAt: null });
    study.entries.push({ id, deckId: "deck", type: "basic",
      front: long && i === 1 ? "x".repeat(4001) : "Front " + id, back: long && i === 2 ? "y".repeat(2001) : "Back " + id,
      tags: [], revision: 1, source: { noteId: id, noteRevision: 1, quote: id } });
    study.cards.push({ id, entryId: id, key: "basic:forward", revision: 1,
      schedule: initialSchedule(new Date(+now + Number(i > 0))) });
  }
  if (n > 100) study.cards.push(study.cards.shift()!);
  study.cards.find(c => c.id === "0")!.schedule.state = "review";
  if (topics) {
    library.subjects[0]!.topics = ["Cells", "Genes", "Plants"].map(name => ({ id: name, name }));
    library.subjects[1]!.topics = [{ id: "other", name: "Algebra" }];
    library.memberships.forEach((m, i) => { m.topicId = i === n ? "other" : i < 2 ? "Cells" : i < 4 ? "Genes" : "Plants"; });
  }
  const save = vi.fn<QuizBuilderProps["onSave"]>().mockResolvedValue("saved");
  const close = vi.fn();
  const view = () => <QuizBuilder initialChoice={topics ? { kind: "topics", topicIds: ["Cells"] } : undefined}
    library={library} study={{ ...study }} now={now} random={() => 0} onSave={save} onClose={close} />;
  const { rerender } = render(view());
  return { save, close, study, refresh: () => rerender(view()) };
}
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
it("uses only subject answers and keeps an exam intact across a conflict and a rejected save", async () => {
  const { save, close } = setup(4);
  save.mockResolvedValueOnce("conflict").mockRejectedValueOnce(new Error());
  click("Turn 1 card into questions");
  click("Continue with 1 question");
  type("Quiz name", "Practice");
  click("Per question");
  click("Exam");
  expect(screen.getByLabelText("Quiz name")).toHaveProperty("maxLength", 256);
  type("Total minutes", "1441");
  expect(screen.getByText(/1,440/)).toBeTruthy();
  expect(screen.getByText("Save for later")).toHaveProperty("disabled", true);
  type("Total minutes", "3");
  click("Save for later");
  await screen.findByText(/Changes conflict/);
  click("Save for later");
  await screen.findByText(/Couldn’t save/);
  expect(close).not.toHaveBeenCalled();
  click("Save for later");
  await waitFor(() => expect(close).toHaveBeenCalledTimes(1));
  const quiz = save.mock.calls[0]![0];
  expect(quiz).toMatchObject({ title: "Practice", kind: "exam", reveal: "end", timer: { mode: "total", seconds: 180 } });
  expect(quiz.questions[0]!.options.sort()).toEqual(["Back 0", "Back 1", "Back 2", "Back 3"]);
  expect(save.mock.calls[2]![0].id).toBe(quiz.id);
});
it("requires distinct manual answers, guards leaving and undoes removal after editing", () => {
  setup(3);
  click(/Turn 1/);
  click("Add wrong answers");
  ["é", "b", " E\u0301 "].forEach((s, i) => type("Wrong answer " + (i + 1), s));
  expect(screen.getByRole("button", { name: "Add question" }).hasAttribute("disabled")).toBe(true);
  type("Wrong answer 3", "c");
  click("Add question");
  click("Edit");
  expect(screen.getByLabelText("Question")).toHaveProperty("maxLength", 4000);
  expect(screen.getByLabelText("Right answer")).toHaveProperty("maxLength", 2000);
  type("Question", "Revised");
  click("Done");
  click("Back");
  click("Keep editing");
  click("Remove");
  click("Undo");
  expect(screen.getByText("Revised")).toBeTruthy();
});
it("reorders all cards and swaps with a harder reserve from the same subject", () => {
  setup(4);
  click("All cards (4)");
  fireEvent.click(screen.getAllByRole("checkbox")[3]!);
  click(/Turn 3/);
  fireEvent.click(screen.getAllByRole("button", { name: "Move down" })[0]!);
  const second = () => screen.getByRole("article", { name: "Question 2" }).textContent;
  expect(second()).toContain("Front 0");
  click("Make harder");
  expect(second()).toContain("Front 3");
  click("Undo");
  expect(second()).toContain("Front 0");
});
it("prioritises due cards and allows swapping at the limit", () => {
  setup(101);
  click("All cards (101)");
  const due = screen.getByLabelText(/Front 0/), reserve = screen.getByLabelText(/Front 100/);
  expect(reserve).toHaveProperty("disabled", true);
  fireEvent.click(due);
  fireEvent.click(reserve);
  click("Turn 100 cards into questions");
  expect(screen.queryByText("Front 0")).toBeNull();
  expect(screen.getByText("Front 100")).toBeTruthy();
  expect(screen.getByText("Continue with 100 questions")).toBeTruthy();
});
it("keeps oversized cards out of questions and wrong answers", () => {
  setup(5, true);
  click("All cards (5)");
  expect(screen.getAllByText(/Needs editing/)).toHaveLength(2);
  click("Turn 3 cards into questions");
  expect(screen.getAllByText("Add wrong answers")).toHaveLength(3);
});
it("starts with the weak topic and scopes questions to selected topics and answers to the subject", () => {
  const { save } = setup(5, false, true);
  expect(screen.getByRole("checkbox", { name: "Cells" })).toBeChecked();
  expect(screen.queryByText("Algebra")).toBeNull();
  expect(screen.getByText("All cards (2)")).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByText("2 questions")).toBeVisible();
  expect(screen.queryByText(/Not enough different/)).toBeNull();
  expect(screen.getByText(/other cards in this subject/)).toBeVisible();
  expect(screen.getByText("Back 2")).toBeVisible();
  expect(screen.queryByText("Front 2")).toBeNull();
  fireEvent.click(screen.getByRole("checkbox", { name: "Genes" }));
  expect(screen.getByText("4 questions")).toBeVisible();
  click("Turn 4 cards into questions");
  click("Continue with 4 questions");
  click("Save for later");
  const questions = save.mock.calls[0]![0].questions;
  expect(questions.map(q => q.topicId)).toEqual(["Cells", "Cells", "Genes", "Genes"]);
  for (const q of questions) expect(q.options.sort()).toEqual(["Back 0", "Back 1", "Back 2", "Back 3"]);
});
it("can switch to a different topic or the whole subject and resets on subject change", () => {
  setup(5, false, true);
  for (const name of ["Cells", "Plants"]) fireEvent.click(screen.getByRole("checkbox", { name }));
  expect(screen.getByText("Due now (0)")).toBeVisible();
  expect(screen.getByLabelText(/Front 4/)).toBeChecked();
  click("Flashcards");
  expect(screen.getByText("All cards (5)")).toBeVisible();
  click("Topics");
  type("Subject", "two");
  expect(screen.queryByText("Plants")).toBeNull();
  expect(screen.getByText("All cards (1)")).toBeVisible();
});
it("blocks a topic draft when a wrong answer from another topic changes or disappears", () => {
  const { study, refresh } = setup(4, false, true);
  click("Turn 2 cards into questions");
  expect(screen.getAllByRole("article")).toHaveLength(2);
  expect(screen.getAllByText(/Back 3/)).toHaveLength(2);
  click("Continue with 2 questions");
  const entry = study.entries[3]!;
  if (entry.type !== "basic") throw Error("Expected basic card");
  study.entries[3] = { ...entry, back: "Changed" };
  refresh();
  expect(screen.getByRole("alert")).toHaveTextContent("source cards changed");
  expect(screen.queryByText("Save for later")).toBeNull();
  study.entries[3] = entry;
  study.cards.splice(3, 1);
  refresh();
  expect(screen.getByRole("alert")).toHaveTextContent("source cards changed");
});
