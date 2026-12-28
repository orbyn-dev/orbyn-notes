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
function setup(n: number) {
  const now = new Date("2026-10-03T14:00Z"), time = now.toISOString();
  const study = emptyStudy();
  const library: LibrarySnapshot = {
    token: { epoch: "epoch", revision: 1 }, metadata: [], tags: [], preferences: { sort: "title" },
    subjects: ["one", "two"].map(id => ({
      id, name: id, state: "active", color: "blue", order: 0, revision: 1,
      examDate: null, createdAt: time, updatedAt: time, topics: [],
    })),
    memberships: [], notes: [],
  };
  for (let i = 0; i <= n; i++) {
    const id = i === n ? "foreign" : String(i);
    library.memberships.push({ noteId: id, subjectId: i === n ? "two" : "one", topicId: null });
    library.notes.push({ id, title: id, tags: [], document: { type: "doc", content: [] },
      revision: 1, createdAt: time, updatedAt: time, trashedAt: null });
    study.entries.push({ id, deckId: "deck", type: "basic", front: "Front " + id, back: "Back " + id,
      tags: [], revision: 1, source: { noteId: id, noteRevision: 1, quote: id } });
    study.cards.push({ id, entryId: id, key: "basic:forward", revision: 1,
      schedule: initialSchedule(new Date(+now + Number(i > 0))) });
  }
  study.cards[0]!.schedule.state = "review";
  const save = vi.fn<QuizBuilderProps["onSave"]>().mockResolvedValue("saved");
  const close = vi.fn();
  render(<QuizBuilder library={library} study={study} now={now} random={() => 0} onSave={save} onClose={close} />);
  return { save, close };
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
  ["a", "b", " A "].forEach((s, i) => type("Wrong answer " + (i + 1), s));
  expect(screen.getByRole("button", { name: "Add question" }).hasAttribute("disabled")).toBe(true);
  type("Wrong answer 3", "c");
  click("Add question");
  click("Edit");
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
