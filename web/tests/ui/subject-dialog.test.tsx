import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { LibraryConflictError, type LibrarySnapshot, type Subject } from "../../src/library/contracts";
import { SubjectDialog } from "../../src/ui/SubjectDialog";

const biology: Subject = {
  id: "b", name: "Biology", color: "green", examDate: null, topics: [],
  state: "active", order: 0, revision: 1, createdAt: "", updatedAt: "",
};
const snapshot: LibrarySnapshot = {
  token: { epoch: "workspace", revision: 1 }, subjects: [biology], notes: [],
  memberships: [], materials: [], quizzes: [], attempts: [], tags: [], metadata: [], preferences: { sort: "edited" },
};
function setup() {
  const library = { createSubject: vi.fn(), updateSubject: vi.fn(), deleteSubject: vi.fn() };
  return { library, snapshot, onSaved: vi.fn(), onClose: vi.fn() };
}
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute("open"); };
});
afterEach(cleanup);
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const change = (value: string) => fireEvent.change(screen.getByLabelText("Name"), { target: { value } });

it("keeps invalid entries focused and defaults to the first available colour", () => {
  const props = setup();
  render(<SubjectDialog {...props} />);
  expect(screen.getByRole("radio", { name: "Blue", checked: true })).toBeTruthy();
  click("Create subject");
  expect(screen.getByRole("alert").textContent).toBe("Enter a name.");
  change(" Biology ");
  click("Create subject");
  expect(screen.getByRole("alert").textContent).toBe("You already have a subject called Biology.");
  expect(document.activeElement).toBe(screen.getByLabelText("Name"));
  change("Maths");
  const date = screen.getByLabelText(/Exam date/);
  fireEvent.change(date, { target: { value: "2001-01-01" } });
  click("Create subject");
  expect(document.activeElement).toBe(date);
  expect(screen.getByRole("alert").textContent).toBe("Choose today or a later date.");
  expect(props.library.createSubject).not.toHaveBeenCalled();
});

it("retains the draft and ID across failure and conflict, then replaces the ID on edit", async () => {
  const props = setup();
  const create = props.library.createSubject;
  const token = { ...snapshot.token, revision: 2 };
  create.mockRejectedValueOnce(new Error("offline"))
    .mockRejectedValueOnce(new LibraryConflictError({ ...snapshot, token }))
    .mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({ subject: biology });
  render(<SubjectDialog {...props} />);
  change("Maths");
  fireEvent.click(screen.getByRole("radio", { name: "Purple" }));
  click("Create subject");
  await screen.findByText(/Could not confirm/);
  click("Retry");
  await screen.findByText(/library changed/);
  expect(screen.getByDisplayValue("Maths")).toBeTruthy();
  click("Retry");
  await screen.findByText(/Could not confirm/);
  const id = create.mock.calls[0]![2];
  expect(create.mock.calls[1]).toEqual(create.mock.calls[0]);
  expect(create.mock.calls[2]).toEqual([{ name: "Maths", examDate: null, color: "purple" }, token, id]);
  change("History");
  click("Create subject");
  await waitFor(() => expect(props.onClose).toHaveBeenCalledOnce());
  expect(create.mock.calls[3]![2]).not.toBe(id);
});

it("edits the existing subject and focuses a name clash returned by storage", async () => {
  const props = setup();
  props.library.updateSubject.mockRejectedValue(new Error("subject_name_conflict: duplicate"));
  render(<SubjectDialog {...props} subject={biology} />);
  expect(screen.getByDisplayValue("Biology")).toBeTruthy();
  change("History");
  click("Save changes");
  expect(screen.getByRole("status").textContent).toBe("Saving…");
  expect(screen.getByRole("button", { name: "Saving…" })).toBeTruthy();
  await screen.findByText("You already have a subject called History.");
  expect(document.activeElement).toBe(screen.getByDisplayValue("History"));
  expect(props.library.updateSubject).toHaveBeenCalledWith("b", expect.objectContaining({ name: "History" }),
    snapshot.token, expect.any(String));
});

it("explains that notes survive and deletes only on confirmation", async () => {
  const props = setup();
  render(<SubjectDialog {...props} subject={biology} deleting />);
  expect(screen.getByText(/notes will be kept and moved out/)).toBeTruthy();
  expect(props.library.deleteSubject).not.toHaveBeenCalled();
  click("Delete subject");
  await waitFor(() => expect(props.onSaved).toHaveBeenCalledOnce());
  expect(props.library.deleteSubject).toHaveBeenCalledWith("b", snapshot.token, expect.any(String));
});

it("shows newer saved details before a retry can replace them", async () => {
  const props = setup();
  const token = { ...snapshot.token, revision: 2 };
  props.library.updateSubject.mockRejectedValueOnce(new LibraryConflictError({
    ...snapshot, token, subjects: [{ ...biology, name: "Genetics", revision: 2 }],
  })).mockResolvedValueOnce({});
  render(<SubjectDialog {...props} subject={biology} />);
  change("Life sciences");
  click("Save changes");
  await screen.findByText(/Genetics/);
  expect(screen.getByDisplayValue("Life sciences")).toBeTruthy();
  const update = props.library.updateSubject;
  expect(update).toHaveBeenCalledOnce();
  click("Retry");
  await waitFor(() => expect(props.onSaved).toHaveBeenCalledOnce());
  expect(update.mock.calls[1]![2]).toEqual(token);
  expect(update.mock.calls[1]![3]).toBe(update.mock.calls[0]![3]);
});

it("returns focus to the opener on dialog cancellation", () => {
  const props = setup();
  const opener = document.body.appendChild(document.createElement("button"));
  opener.focus();
  const view = render(<SubjectDialog {...props} />);
  screen.getByLabelText("Name").focus();
  fireEvent(screen.getByRole("dialog"), new Event("cancel", { cancelable: true }));
  expect(props.onClose).toHaveBeenCalledOnce();
  view.unmount();
  expect(document.activeElement).toBe(opener);
  opener.remove();
});
