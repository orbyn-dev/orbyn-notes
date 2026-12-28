import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { beforeAll, expect, it, vi } from "vitest";
import { LibraryConflictError, type LibrarySnapshot } from "../../src/library/contracts";
import { SubjectView } from "../../src/ui/SubjectView";

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
});

const token = { epoch: "e", revision: 1 };
const tomorrow = new Date();
tomorrow.setDate(tomorrow.getDate() + 1);
const examDate = [tomorrow.getFullYear(), tomorrow.getMonth() + 1, tomorrow.getDate()]
  .map(v => String(v).padStart(2, "0")).join("-");
const snapshot = {
  token, subjects: [{ id: "bio", name: "Biology", state: "active", examDate,
    topics: [{ id: "a", name: "Cells" }] }],
  memberships: ["Loose", "ATP", "Trash", "Algebra"].map(noteId => ({
    noteId, subjectId: noteId === "Algebra" ? "math" : "bio", topicId: noteId === "Loose" ? null : "a",
  })),
  notes: ["Loose", "ATP", "Trash", "Algebra"].map((id, i) => ({
    id, title: id, document: { type: "doc" }, updatedAt: "2026-01-0" + (i + 1), trashedAt: i === 2 ? "deleted" : null,
  })),
  metadata: [{ noteId: "Algebra", tagIds: ["x"] }],
  tags: [{ id: "x", state: "active", name: "maths" }],
} as unknown as LibrarySnapshot;

function setup() {
  const library = { createTopic: vi.fn(), renameTopic: vi.fn(), deleteTopic: vi.fn(),
    updateSubject: vi.fn(), setNoteSubject: vi.fn() };
  const actions = { onOpen: vi.fn(), onGraph: vi.fn(), onNewNote: vi.fn() };
  function Host() {
    const [data, setData] = useState(snapshot);
    return <SubjectView snapshot={data} onSnapshot={setData} subjectId="bio" library={library} {...actions} />;
  }
  render(<Host />);
  return { ...library, ...actions };
}
const click = (text: string) => fireEvent.click(screen.getByText(text));

it("continues the latest active note, counts only local notes and puts loose notes last", () => {
  const calls = setup();
  click("ATP");
  expect(calls.onOpen).toHaveBeenCalledWith("ATP");
  expect(screen.getByText("1 item")).toBeTruthy();
  expect(screen.getByText("In 1 day")).toBeTruthy();
  click("Cells");
  expect(screen.queryByText(/Trash|Algebra|maths/)).toBeNull();
  expect(screen.getByText("ATP").compareDocumentPosition(screen.getByText("Loose")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  fireEvent.click(screen.getByLabelText("Add to Cells"));
  expect(calls.onNewNote).toHaveBeenCalledWith("bio", "a");
});

it("keeps the draft and retries against the conflict snapshot", async () => {
  const { createTopic } = setup();
  const current = { ...snapshot, token: { ...token, revision: 2 } };
  createTopic.mockRejectedValueOnce(new LibraryConflictError(current)).mockResolvedValueOnce({ snapshot: current });
  click("New topic");
  fireEvent.change(screen.getByLabelText("Topic name"), { target: { value: "DNA" } });
  click("Save");
  await screen.findByText(/library changed/);
  expect(screen.getByDisplayValue("DNA")).toBeTruthy();
  click("Save");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(createTopic).toHaveBeenLastCalledWith("bio", "DNA", current.token, expect.any(String));
  expect(createTopic.mock.calls[0]?.[3]).not.toEqual(createTopic.mock.calls[1]?.[3]);
});

it("prevents retrying an assignment after the note leaves the subject", async () => {
  const { setNoteSubject } = setup();
  setNoteSubject.mockRejectedValueOnce(new LibraryConflictError({ ...snapshot, memberships: [] }));
  click("Materials");
  fireEvent.click(screen.getByLabelText("Set topic for ATP"));
  fireEvent.change(screen.getByRole("combobox"), { target: { value: "" } });
  click("Save");
  await screen.findByText("This item is no longer available.");
  expect(screen.queryByText("Save")).toBeNull();
  expect(setNoteSubject).toHaveBeenCalledWith("ATP", { subjectId: "bio", topicId: null }, token, expect.any(String));
});
