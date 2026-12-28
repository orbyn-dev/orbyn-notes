import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { QuizPlayer, type QuizPlayerProps } from "../../src/ui/QuizPlayer";

afterEach(cleanup);
function fixture(): QuizPlayerProps {
  const date = new Date(0).toISOString();
  return {
    quiz: {
      id: "test", subjectId: "biology", title: "Cells", revision: 1, createdAt: date, updatedAt: date,
      kind: "exam", timer: { mode: "total", seconds: 360 }, reveal: "end",
      questions: ["First?", "Second?"].map(prompt => ({
        id: prompt, topicId: "t", level: 1, prompt, options: ["Blue", "Red", "Green", "Orange"],
        answer: 1, explanation: "Because", hint: "Hint text",
        origin: { kind: "note", noteId: "n", noteRevision: 1, passage: "Private passage" },
      })),
    },
    topicNames: new Map([["t", "Secret topic"]]), now: () => 0, random: () => .99,
    onSave: vi.fn(), onFinish: vi.fn(), onOpenSource: vi.fn(), onLeave: vi.fn(), onRetry: vi.fn(),
  };
}
const key = (key: string) => fireEvent.keyDown(document.body, { key });
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

it("withholds feedback and settles a hidden exam at its deadline before accepting another answer", async () => {
  let now = 0;
  const props = fixture();
  render(<QuizPlayer {...props} now={() => now}/>);
  click("Start exam");
  click("Hide the timer");
  key("2");
  key("f");
  key("Enter");
  expect(document.activeElement?.textContent).toBe("Second?");
  expect(screen.queryByRole("timer")).toBeNull();
  expect(document.body.textContent).not.toMatch(/Because|Hint|Private passage|Secret topic|✓ Right answer/);
  now = 300000;
  fireEvent(document, new Event("visibilitychange"));
  expect(screen.getByRole("status").textContent).toBe("1 minute left");
  now = 500000;
  key("2");
  expect(screen.getByText(/Time ran out/)).toBeTruthy();
  await waitFor(() => expect(props.onFinish).toHaveBeenCalledWith(expect.objectContaining({
    elapsedMs: 360000, answers: [expect.objectContaining({ choice: 1, flagged: true }), expect.objectContaining({ choice: null })],
  })));
  click("Missed 1");
  expect(screen.queryByText(/First\?/)).toBeNull();
  click("Open source");
  expect(props.onOpenSource).toHaveBeenCalledWith(props.quiz.questions[1]!.origin);
});

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute("open"); };
});

it("ignores shortcuts in the confirmation dialog and submits only on confirmation", async () => {
  const props = fixture();
  render(<QuizPlayer {...props}/>);
  click("Start exam");
  click("Submit exam");
  key("2");
  key("Enter");
  expect(props.onFinish).not.toHaveBeenCalled();
  const dialog = screen.getByRole("dialog");
  expect(dialog.textContent).toContain("2 questions not answered (1, 2)");
  fireEvent.click(within(dialog).getByText("Submit exam"));
  await waitFor(() => expect(props.onFinish).toHaveBeenCalledTimes(1));
  expect(screen.getByText("Missed 2")).toBeTruthy();
});

it("keeps going after a failed save, pauses on leave and restores the checked question", async () => {
  const props = fixture();
  props.quiz.kind = "quiz";
  props.quiz.reveal = "each";
  const save = vi.fn<QuizPlayerProps["onSave"]>().mockRejectedValueOnce(Error());
  const view = render(<QuizPlayer {...props} onSave={save}/>);
  click("Hint");
  expect(await screen.findByRole("alert")).toBeTruthy();
  key("1");
  key("Enter");
  expect(screen.getByText("✕ Not quite")).toBeTruthy();
  click("Leave");
  await waitFor(() => expect(props.onLeave).toHaveBeenCalled());
  const [attempt, index] = save.mock.calls.at(-1)!;
  view.unmount();
  render(<QuizPlayer {...props} saved={{ attempt, index }} now={() => 800000}/>);
  expect(screen.queryByText("First?")).toBeNull();
  click("Resume");
  expect(screen.getByText("✕ Not quite")).toBeTruthy();
  expect(screen.getByRole("timer").textContent).toBe("6:00");
});

it("guards score exits until the same submission saves", async () => {
  const props = fixture(), finish = vi.fn().mockRejectedValueOnce(Error());
  render(<QuizPlayer {...props} onFinish={finish}/>);
  click("Start exam");
  click("Submit exam");
  fireEvent.click(within(screen.getByRole("dialog")).getByText("Submit exam"));
  await screen.findByRole("alert");
  for (const name of ["Back to Study", "Retry the 2 you missed", "Take it again, reshuffled"]) {
    click(name);
    click("Cancel");
  }
  expect(props.onLeave).not.toHaveBeenCalled();
  expect(props.onRetry).not.toHaveBeenCalled();
  click("Retry the 2 you missed");
  click("Leave without saving");
  expect(props.onRetry).toHaveBeenCalledWith(finish.mock.calls[0]![0]);
  click("Try again");
  await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  expect(finish.mock.calls[1]![0]).toBe(finish.mock.calls[0]![0]);
  click("Back to Study");
  expect(props.onLeave).toHaveBeenCalledOnce();
});

it("allows leaving after repeated save failures", async () => {
  const props = fixture(), save = vi.fn(() => false);
  render(<QuizPlayer {...props} onSave={save}/>);
  click("Start exam");
  click("Leave");
  await screen.findByRole("alert");
  click("Try again");
  await screen.findByText("Leave without saving");
  expect(save).toHaveBeenCalledTimes(2);
  expect(props.onLeave).not.toHaveBeenCalled();
  click("Leave without saving");
  expect(props.onLeave).toHaveBeenCalledOnce();
});
