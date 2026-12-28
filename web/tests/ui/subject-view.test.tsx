import { FileStoreError } from "../../src/files/store";
import * as desktop from "../../src/desktop/window";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { beforeAll, expect, it, vi } from "vitest";
import { LibraryCapacityError, LibraryConflictError, type LibrarySnapshot } from "../../src/library/contracts";
import { subjectStubs } from "./subject-stubs";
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
  token, materials: [], subjects: [{ id: "bio", name: "Biology", state: "active", examDate,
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

function setup(initial = snapshot) {
  const library = { ...subjectStubs(), read: vi.fn() };
  const actions = { onOpen: vi.fn(), onGraph: vi.fn(), onNewNote: vi.fn() };
  function Host() {
    const [data, setData] = useState(initial);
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
  click("Write a note");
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

const link = { kind: "link", id: "l", subjectId: "bio", topicId: "a", title: "Reading", note: "",
  url: "https://example.org/", revision: 1, createdAt: "", updatedAt: "" } as const;
const work = { ...link, kind: "homework" as const, id: "w", title: "Worksheet",
  dueDate: "2000-01-01", doneAt: null, noteIds: ["ATP"] };
const change = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const menu = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const closed = () => waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

it("validates links, preserves fields and replays an uncertain create only once", async () => {
  const { createMaterial } = setup();
  createMaterial.mockRejectedValueOnce(new LibraryCapacityError()).mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce({ snapshot: { ...snapshot, materials: [link] } });
  menu("Add");
  click("Add a link");
  change("Title", link.title);
  change("Address", "javascript:alert(1)");
  click("Save");
  expect(screen.getByRole("alert").textContent).toMatch(/https/);
  expect(createMaterial).not.toHaveBeenCalled();
  change("Address", link.url);
  click("Save");
  await screen.findByText(/library is full/);
  expect(screen.getByDisplayValue(link.title)).toBeTruthy();
  click("Save");
  await screen.findByText(/confirm the change/);
  click("Save");
  await closed();
  expect(createMaterial.mock.calls[2]).toEqual(createMaterial.mock.calls[1]);
  const anchor = screen.getByRole("link") as HTMLAnchorElement;
  expect([anchor.href, anchor.target, anchor.rel]).toEqual([link.url, "_blank", "noopener noreferrer"]);
});

it("limits homework to this subject, orders deadlines, and updates completion in both directions", async () => {
  const current = { ...snapshot, materials: [link, { ...work, title: "Later", id: "next", dueDate: examDate },
    { ...work, title: "Other", subjectId: "math", id: "other" }, work] };
  const { setHomeworkDone, updateMaterial } = setup(current);
  expect(screen.getByText("4 items")).toBeTruthy();
  expect(screen.queryByText("Other")).toBeNull();
  expect(screen.getByText(/Overdue/)).toBeTruthy();
  expect(screen.getByText("Worksheet").compareDocumentPosition(screen.getByText("Later")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  click("Materials");
  menu("More for Worksheet");
  click("Edit");
  expect(screen.queryByText(/Algebra|Trash/)).toBeNull();
  change("Title", "Diagram");
  updateMaterial.mockRejectedValueOnce(new LibraryConflictError({ ...current, token: { ...token, revision: 2 } }));
  click("Save");
  await screen.findByText(/changed elsewhere/);
  expect(screen.getByDisplayValue("Diagram")).toBeTruthy();
  expect(updateMaterial.mock.calls[0]?.[1]).toMatchObject({ noteIds: ["ATP"], topicId: "a", title: "Diagram" });
  click("Cancel");
  setHomeworkDone.mockResolvedValueOnce({ snapshot: { ...current, materials: [{ ...work, doneAt: "today" }] } })
    .mockResolvedValueOnce({ snapshot: current });
  fireEvent.click(screen.getByLabelText("Done: Worksheet"));
  await screen.findByText("Done", { selector: "small" });
  click("Overview");
  expect(screen.queryByText("Worksheet")).toBeNull();
  click("Materials");
  fireEvent.click(screen.getByLabelText("Done: Worksheet"));
  await screen.findByText(/Overdue/);
  expect(setHomeworkDone.mock.calls.map(call => call[1])).toEqual([true, false]);
});

it("asks before deleting a link and keeps the note in the same topic", async () => {
  const { deleteMaterial } = setup({ ...snapshot, materials: [link] });
  deleteMaterial.mockResolvedValueOnce({ snapshot });
  click("Materials");
  menu("More for Reading");
  fireEvent.click(screen.getByRole("menuitem", { name: "Delete" }));
  expect(deleteMaterial).not.toHaveBeenCalled();
  menu("Delete");
  await closed();
  expect(deleteMaterial).toHaveBeenCalledWith("l", token, expect.any(String));
  expect(screen.queryByRole("link")).toBeNull();
  expect(screen.getByText("ATP")).toBeTruthy();
});

it("creates homework under the chosen topic with only the selected subject note", async () => {
  const { createMaterial, setHomeworkDone } = setup();
  createMaterial.mockResolvedValueOnce({ snapshot: { ...snapshot, materials: [work] } });
  click("Materials");
  menu("Add to Cells");
  click("Add homework");
  change("Title", work.title);
  change("Due date", work.dueDate);
  change("Note", "Questions 1 to 8");
  fireEvent.click(screen.getByLabelText("ATP"));
  click("Save");
  await closed();
  expect(createMaterial).toHaveBeenCalledWith({
    kind: "homework", title: work.title, dueDate: work.dueDate, note: "Questions 1 to 8",
    topicId: "a", subjectId: "bio", noteIds: ["ATP"],
  }, token, expect.any(String));
  click("Overview");
  expect(screen.getByText("Worksheet")).toBeTruthy();
  setHomeworkDone.mockResolvedValueOnce({ snapshot: { ...snapshot, materials: [{ ...work, doneAt: "today" }] } });
  fireEvent.click(screen.getByLabelText("Done: Worksheet"));
  await waitFor(() => expect(screen.queryByText("Worksheet")).toBeNull());
  expect(document.activeElement).toBe(screen.getByText("Change"));
});

const pdf = { ...link, id: "p", kind: "pdf" as const, size: 3250586, title: "Chapter/5" };
function choose(name = "Reading.PDF") {
  const file = new File(["%PDF-"], name);
  const picker = screen.getByLabelText("PDF file") as HTMLInputElement;
  expect(picker.multiple).toBe(false);
  fireEvent.change(picker, { target: { files: [file] } });
  return file;
}
const submitPdf = () => click("Add PDF");

it("adds in a topic, replays only an unchanged PDF and cancels pending work", async () => {
  const { addPdf } = setup();
  addPdf.mockRejectedValueOnce(Error("offline")).mockRejectedValueOnce(Error("offline")).mockRejectedValueOnce(Error("offline"))
    .mockReturnValueOnce(new Promise(() => {}));
  click("Materials");
  menu("Add to Cells");
  click("Add a PDF");
  const file = choose();
  expect(screen.getByDisplayValue("Reading")).toBeTruthy();
  expect(screen.getByText(/clearing browser data deletes it/i)).toBeTruthy();
  change("Title", "Book");
  for (let i = 0; i < 3; i++) {
    if (i === 2) change("Note", "Page 1");
    submitPdf();
    await screen.findByText(/confirm the change/);
  }
  const calls = addPdf.mock.calls;
  expect(calls[0]!.slice(0, 3)).toEqual([{ subjectId: "bio", topicId: "a", title: "Book", note: "" }, file, token]);
  expect(calls[1]!.slice(0, 4)).toEqual(calls[0]!.slice(0, 4));
  expect(calls[1]![0]).toBe(calls[0]![0]);
  expect(calls[1]![1]).toBe(file);
  expect(calls[1]![2]).toBe(token);
  expect(calls[2]![3]).not.toBe(calls[1]![3]);
  choose();
  submitPdf();
  expect(calls[3]![0].title).toBe("Book");
  expect(calls[3]![3]).not.toBe(calls[2]![3]);
  expect(screen.getByText("Adding PDF…")).toBeTruthy();
  click("Cancel");
  expect(calls[3]![4].aborted).toBe(true);
  await closed();
});

it("keeps the empty subject draft through file, storage and conflict failures", async () => {
  const { addPdf } = setup({ ...snapshot, notes: [], subjects: [{ ...snapshot.subjects[0]!, topics: [] }] });
  click("Add a PDF");
  choose();
  change("Note", "Keep me");
  const full = { ...snapshot, materials: Array.from({ length: 100 }, (_, i) => ({ ...pdf, id: String(i), subjectId: "math" })) };
  for (const [error, message] of [
    [new FileStoreError("too_large"), /25 MB/], [new FileStoreError("not_pdf"), /not a PDF/],
    [new FileStoreError("storage_blocked"), /storage is blocked/i],
    [new FileStoreError("storage_full"), "Nothing was added. Free up space on this device, then try again."],
    [new LibraryConflictError(full), /changed elsewhere/], [new LibraryCapacityError(), /100 PDFs/],
  ] as const) {
    addPdf.mockRejectedValueOnce(error);
    if (screen.queryByText("Choose another file")) choose("Replacement.pdf");
    if (screen.queryByText("Try again")) click("Try again");
    else submitPdf();
    await screen.findByText(message);
    expect(screen.getByDisplayValue("Keep me")).toBeTruthy();
  }
});

it("filters local PDFs, edits metadata and confirms deletion", async () => {
  const { addPdf, updateMaterial, deleteMaterial } = setup();
  const current = { ...snapshot, materials: [pdf, link, { ...pdf, id: "x", subjectId: "math", title: "Foreign" }] };
  addPdf.mockResolvedValue({ snapshot: current });
  menu("Add");
  click("Add a PDF");
  choose();
  submitPdf();
  await closed();
  menu("PDFs 1");
  expect(screen.getByRole("button", { name: "Links 1" })).toBeTruthy();
  expect(screen.queryByText(/ATP|Foreign|Reading/)).toBeNull();
  expect(screen.getByText("3.1 MB")).toBeTruthy();
  menu("More for Chapter/5");
  click("Edit");
  change("Title", "Book");
  updateMaterial.mockResolvedValue({ snapshot: current });
  click("Save");
  await closed();
  expect(updateMaterial.mock.calls[0]![1]).toEqual({ kind: "pdf", subjectId: "bio", topicId: "a", title: "Book", note: "" });
  menu("More for Chapter/5");
  fireEvent.click(screen.getByRole("menuitem", { name: "Delete" }));
  deleteMaterial.mockResolvedValue({ snapshot });
  menu("Delete");
  await closed();
  expect(deleteMaterial).toHaveBeenCalledWith("p", token, expect.any(String));
});

it("distinguishes read failures and clears the downloaded bytes and URL", async () => {
  const { readPdf } = setup({ ...snapshot, materials: [pdf] });
  click("Materials");
  const bytes = Uint8Array.of(42);
  readPdf.mockRejectedValueOnce(new FileStoreError("missing")).mockRejectedValueOnce(new FileStoreError("unreadable"))
    .mockRejectedValueOnce(Error("offline")).mockResolvedValueOnce(bytes);
  menu("More for Chapter/5");
  fireEvent.click(screen.getByRole("menuitem", { name: "Save a copy" }));
  await screen.findByText(/not on this device/);
  menu("Save a copy");
  await screen.findByText(/can’t read this PDF/i);
  menu("Save a copy");
  await screen.findByText(/couldn’t save a copy/i);
  expect(screen.getByRole("alert").textContent).not.toMatch(/delete/i);
  const revoke = vi.fn();
  vi.stubGlobal("URL", class extends URL { static createObjectURL = () => "blob:copy"; static revokeObjectURL = revoke; });
  const download = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  try {
    menu("Save a copy");
    await waitFor(() => expect(revoke).toHaveBeenCalledWith("blob:copy"), { timeout: 2000 });
    expect((download.mock.instances[0] as HTMLAnchorElement).download).toBe("Chapter-5.pdf");
    expect(bytes[0]).toBe(0);
  } finally { download.mockRestore(); vi.unstubAllGlobals(); }
});

it("omits unsupported native PDF downloads from both actions", () => {
  const native = vi.spyOn(desktop, "isDesktop").mockReturnValue(true);
  try {
    setup({ ...snapshot, materials: [pdf] });
    click("Materials");
    menu("More for Chapter/5");
    expect(screen.queryByText("Save a copy")).toBeNull();
  } finally { native.mockRestore(); }
});

it("cancels a read when leaving Materials and wipes any late bytes", async () => {
  const { readPdf } = setup({ ...snapshot, materials: [pdf] });
  let finish!: (bytes: Uint8Array) => void;
  readPdf.mockReturnValue(new Promise(resolve => { finish = resolve; }));
  click("Materials");
  menu("Save a copy");
  click("Overview");
  expect(readPdf.mock.calls[0]![1].aborted).toBe(true);
  const bytes = Uint8Array.of(1);
  finish(bytes);
  await waitFor(() => expect(bytes[0]).toBe(0));
});
