import type { TiptapEditorHTMLElement } from "@tiptap/core";
import type { NotesStore } from "../../src/domain/contracts";
import type { NoteLinkService } from "../../src/links/contracts";
import { NewNote } from "../../src/ui/NewNote";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { LibrarySnapshot } from "../../src/library/contracts";
import { NoteSubject } from "../../src/ui/NoteSubject";
import { NoteSourcesPanel } from "../../src/ui/NoteSourcesPanel";

HTMLDialogElement.prototype.showModal ??= function () {
  this.setAttribute("open", "");
  this.querySelector("button")?.focus();
};
HTMLDialogElement.prototype.close ??= function () {
  this.removeAttribute("open");
};

const snapshot = {
  token: { epoch: "e", revision: 4 },
  subjects: [
    { id: "b", state: "active", name: "Biology", topics: [{ id: "c", name: "Cells" }] },
    { id: "m", state: "active", name: "Maths", topics: [{ id: "a", name: "Algebra" }] },
    { id: "d", state: "deleted", name: "History", topics: [] },
  ],
  notes: ["Self", "Cell structure", "Plants", "Trashed", "Cell count"].map(
    (title, i) => ({ id: String(i), title, trashedAt: i === 3 ? "yesterday" : null }),
  ),
  memberships: ["b", "b", "b", "b", "m"].map((subjectId, i) => ({
    noteId: String(i), subjectId, topicId: i === 0 ? "c" : null,
  })),
} as unknown as LibrarySnapshot;

it("keeps the draft topic on cancel and clears it on a confirmed move", () => {
  const onChange = vi.fn();
  render(<NoteSubject snapshot={snapshot} value={{ subjectId: "b", topicId: "c" }} onChange={onChange} />);
  expect(screen.queryByText("Algebra")).toBeNull();
  expect(screen.queryByText("History")).toBeNull();
  const subject = screen.getByLabelText("Subject");
  const move = () => fireEvent.change(subject, { target: { value: "m" } });
  move();
  expect(screen.getByRole("dialog").textContent).toContain("topic will be cleared");
  fireEvent.click(screen.getByText("Cancel"));
  expect(document.activeElement).toBe(subject);
  expect(onChange).not.toHaveBeenCalled();
  move();
  fireEvent.click(screen.getByText("Move note"));
  expect(onChange).toHaveBeenCalledWith({ subjectId: "m", topicId: null });
});

it("saves a topic with the current token and publishes the returned snapshot", async () => {
  const updated = { ...snapshot, memberships: [] };
  const setNoteSubject = vi.fn().mockResolvedValue({ snapshot: updated });
  const onSaved = vi.fn();
  render(<NoteSubject snapshot={snapshot} noteId="0" library={{ setNoteSubject }} onSaved={onSaved} />);
  fireEvent.change(screen.getByLabelText("Topic"), { target: { value: "" } });
  expect(setNoteSubject).toHaveBeenCalledWith("0", { subjectId: "b", topicId: null },
    snapshot.token, expect.stringMatching(/^[0-9a-f-]{36}$/));
  await waitFor(() => expect(onSaved).toHaveBeenCalledWith(updated));
});

it("searches only other live notes in the saved subject", () => {
  const onInsert = vi.fn();
  render(<NoteSourcesPanel snapshot={snapshot} noteId="0" phone={false}
    onClose={vi.fn()} onInsert={onInsert} />);
  expect(screen.getByRole("status").textContent).toBe("2 notes");
  expect(screen.getByText("Plants")).toBeTruthy();
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "CELL" } });
  fireEvent.click(screen.getByRole("button", { name: /Link in text/ }));
  expect(onInsert).toHaveBeenCalledWith("1");
});

it("prompts an unfiled draft and returns focus when the phone sheet closes", () => {
  const opener = document.createElement("button");
  document.body.append(opener);
  opener.focus();
  const onClose = vi.fn();
  const view = render(<NoteSourcesPanel snapshot={snapshot} draftSubjectId={null}
    phone onClose={onClose} onInsert={vi.fn()} />);
  expect(screen.getByRole("status").textContent).toContain("Choose a subject");
  expect(screen.queryByRole("searchbox")).toBeNull();
  fireEvent(screen.getByRole("dialog"), new Event("cancel", { cancelable: true }));
  expect(onClose).toHaveBeenCalledOnce();
  view.unmount();
  expect(document.activeElement).toBe(opener);
  opener.remove();
});

it("adds Sources after saving without disturbing the editor and inserts at the caret", async () => {
  Object.defineProperty(Range.prototype, "getClientRects", { configurable: true, value: () => [] });
  Object.defineProperty(Range.prototype, "getBoundingClientRect", { configurable: true, value: () => new DOMRect() });
  const target = { kind: "note", accountId: crypto.randomUUID(), libraryEpoch: crypto.randomUUID(), noteId: "1" };
  const token = { epoch: target.libraryEpoch, revision: 4 };
  const service = {
    admission: async () => ({ mode: "current" }), subscribe: () => vi.fn(), onInvalidate: () => vi.fn(),
    reference: async () => ({ token, target }), resolve: async () => ({ status: "available", title: "Cell structure", target, token }),
  } as unknown as NoteLinkService;
  const update = vi.fn(async () => snapshot.notes[0]!);
  const store = { create: async () => snapshot.notes[0], update } as unknown as NotesStore;
  const { container } = render(<NewNote store={store} onBack={vi.fn()} onSaved={vi.fn()}
    filing={{ snapshot: { ...snapshot, token }, library: { read: vi.fn(), setNoteSubject: vi.fn() },
      disabled: false, onSaved: vi.fn() }} noteLinks={{ service, onOpen: vi.fn() }} />);
  expect(screen.queryByLabelText("Sources")).toBeNull();
  const node = container.querySelector<TiptapEditorHTMLElement>(".tiptap")!;
  node.focus();
  act(() => { node.editor!.chain().insertContent("AB").setTextSelection(2).run(); });
  const trigger = await screen.findByLabelText("Sources");
  expect(node).toHaveFocus();
  expect(node.editor!.state.selection.from).toBe(2);
  fireEvent.click(trigger);
  expect(screen.getByLabelText("Search Biology")).toHaveFocus();
  fireEvent.click(screen.getByText("Cell structure"));
  await waitFor(() => expect(update).toHaveBeenCalled());
  expect(node.editor!.getJSON().content?.[0]?.content).toMatchObject([
    { text: "A" }, { type: "noteLink", attrs: { target } }, { text: "B" },
  ]);
  fireEvent.keyDown(screen.getByLabelText("Search Biology"), { key: "Escape" });
  expect(trigger).toHaveFocus();
});
