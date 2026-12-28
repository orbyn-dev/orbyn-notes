import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { checkClose } from "../../src/desktop/closeGuard";
import { afterEach, expect, it, vi } from "vitest";
import type { LibrarySnapshot } from "../../src/library/contracts";
import { PdfOpenError, type OpenPdf } from "../../src/pdf/contracts";
import { SubjectView } from "../../src/ui/SubjectView";
import { subjectStubs } from "./subject-stubs";

const openPdf = vi.fn<OpenPdf>();
const field = () => screen.getByLabelText("Notes on this PDF");
vi.mock("../../src/pdf/engine", () => ({ openPdf }));
afterEach(() => vi.restoreAllMocks());
const button = (name: string) => screen.getByRole("button", { name });
function setup() {
  vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(400);
  const snapshot = {
    token: { epoch: "a", revision: 1 }, notes: [], memberships: [], tags: [], metadata: [],
    subjects: [{ id: "s", name: "Biology", state: "active", topics: [] }],
    materials: [{ id: "p", subjectId: "s", topicId: null, kind: "pdf", title: "Book", note: "", size: 10 }],
  } as unknown as LibrarySnapshot;
  const library = { ...subjectStubs(), read: vi.fn(), readPdf: vi.fn(async () => new Uint8Array([1])) };
  const draw = vi.fn(async () => {});
  const close = vi.fn(async () => {});
  openPdf.mockResolvedValue({ pages: 2, close, page: async () => ({ width: 1, height: 2, render: draw }) });
  const onPdfDirty = vi.fn();
  library.updateMaterial.mockRejectedValue(new Error("storage"));
  const props = { onPdfDirty, subjectId: "s", library, snapshot, onSnapshot: vi.fn(), onOpen: vi.fn(), onNewNote: vi.fn() };
  const view = render(<SubjectView {...props} />);
  fireEvent.click(screen.getByText("Materials"));
  expect(library.readPdf).not.toHaveBeenCalled();
  fireEvent.click(button("Open Book"));
  const refresh = (change: Partial<LibrarySnapshot>) =>
    view.rerender(<SubjectView {...props} snapshot={{ ...snapshot, ...change }} />);
  const switchWorkspace = () => view.rerender(<SubjectView {...props} library={{ ...library }} />);
  const invalidate = () => view.rerender(<SubjectView {...props} snapshot={null} />);
  return { draw, close, switchWorkspace, invalidate, refresh, snapshot, library, onPdfDirty, remove: () => refresh({ materials: [] }) };
}

it("keeps drafts and page position, gates Back on flush and restores row focus", async () => {
  const { draw, close } = setup();
  await screen.findByText("Page 1 of 2");
  expect(button("Previous page")).toBeDisabled();
  fireEvent.change(field(), { target: { value: "Keep" } });
  fireEvent.keyDown(screen.getByRole("region", { name: "PDF" }), { key: "PageDown" });
  fireEvent.click(button("Notes"));
  fireEvent.click(button("PDF"));
  expect(screen.getByText("Page 2 of 2")).toBeVisible();
  expect(button("Next page")).toBeDisabled();
  fireEvent.click(button("Zoom in"));
  await waitFor(() => expect(draw).toHaveBeenCalledWith(expect.objectContaining({ width: 500 })));

  fireEvent.click(button("Biology"));
  await screen.findByText("Not saved");
  expect(screen.getByDisplayValue("Keep")).toBeVisible();
  fireEvent.click(button("Discard changes"));
  expect(field()).toHaveValue("");
  expect(close).not.toHaveBeenCalled();
  fireEvent.click(button("Biology"));
  await waitFor(() => expect(button("Open Book")).toHaveFocus());
  expect(close).toHaveBeenCalledOnce();
});

it("keeps notes usable on error, retries and releases the file on removal", async () => {
  openPdf.mockRejectedValueOnce(new PdfOpenError("unavailable"));
  const { close, remove } = setup();
  await screen.findByText(/needs a connection/);
  expect(field()).toBeEnabled();
  fireEvent.click(button("Try again"));
  await screen.findByText("Page 1 of 2");
  remove();
  expect(await screen.findByText(/PDF is no longer available/)).toBeVisible();
  expect(close).toHaveBeenCalledOnce();
  expect(openPdf.mock.calls.at(-1)![1].aborted).toBe(true);
});

it("aborts a pending open and closes a late result without touching transferred bytes", async () => {
  let finish!: (file: Awaited<ReturnType<OpenPdf>>) => void;
  openPdf.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  const { close, remove } = setup();
  await waitFor(() => expect(finish).toBeTypeOf("function"));
  const [bytes, signal] = openPdf.mock.calls.at(-1)!;
  remove();
  expect(signal.aborted).toBe(true);
  const page = vi.fn();
  finish({ pages: 1, close, page });
  await waitFor(() => expect(close).toHaveBeenCalledOnce());
  expect(page).not.toHaveBeenCalled();
  expect(bytes[0]).toBe(1);
});

it("does not offer a retry that cannot help", async () => {
  openPdf.mockRejectedValueOnce(new PdfOpenError("password"));
  setup();
  await screen.findByText(/has a password/);
  expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
});

it.each(["PDF", "subject", "library"])("keeps unsaved notes after external deletion of the %s", async what => {
  const { refresh, snapshot, library, onPdfDirty, invalidate, switchWorkspace } = setup();
  await screen.findByText("Page 1 of 2");
  fireEvent.change(field(), { target: { value: "Keep this" } });
  if (what === "subject") {
    refresh({ token: { epoch: "a", revision: 2 }, materials: [{ ...snapshot.materials[0]!, note: "Other" }] });
    expect(button("Keep mine")).toBeVisible();
  }
  if (what === "library") {
    fireEvent.blur(field());
    await screen.findByText("Not saved");
    invalidate();
  }
  refresh({ materials: [], subjects: what === "PDF" ? snapshot.subjects : [],
    token: { epoch: what === "library" ? "b" : "a", revision: 3 } });
  const draft = await screen.findByRole("textbox", { name: /This PDF was deleted/ });
  expect(draft).toHaveValue("Keep this");
  expect(draft).toHaveAttribute("readonly");
  expect(draft).toHaveFocus();
  expect(onPdfDirty).toHaveBeenLastCalledWith(true);
  if (what === "library") switchWorkspace();
  else fireEvent.click(button("Discard"));
  expect(screen.queryByDisplayValue("Keep this")).toBeNull();
  expect(onPdfDirty).toHaveBeenLastCalledWith(false);
  if (what === "PDF") expect(screen.getByText("Materials")).toHaveFocus();
});

it("still saves when the reader closes right after typing", async () => {
  const { library, snapshot, switchWorkspace } = setup();
  library.updateMaterial.mockResolvedValue({ snapshot: { ...snapshot,
    token: { epoch: "a", revision: 2 }, materials: [{ ...snapshot.materials[0]!, note: "Last words" }] } } as never);
  await screen.findByText("Page 1 of 2");
  fireEvent.change(field(), { target: { value: "Last words" } });
  switchWorkspace();
  await waitFor(() => expect(library.updateMaterial).toHaveBeenCalledOnce());
  expect(library.updateMaterial.mock.calls[0]).toContainEqual(expect.objectContaining({ note: "Last words" }));
  expect(screen.queryByDisplayValue("Last words")).toBeNull();
});

it("scrolls before turning and enters the preceding page at its bottom", async () => {
  setup();
  await screen.findByText("Page 1 of 2");
  const node = screen.getByRole("group", { name: "PDF page" });
  Object.defineProperties(node, { clientHeight: { value: 200 }, scrollHeight: { value: 350 } });
  const press = (key: string) => fireEvent.keyDown(node, { key });
  press("PageDown");
  expect(node.scrollTop).toBe(150);
  expect(screen.getByText("Page 1 of 2")).toBeVisible();
  press("PageDown");
  expect(node.scrollTop).toBe(0);
  node.scrollTop = 120;
  press("PageUp");
  expect(node.scrollTop).toBe(0);
  expect(screen.getByText("Page 2 of 2")).toBeVisible();
  press("PageUp");
  await waitFor(() => expect(node.scrollTop).toBe(150));
  expect(screen.getByText("Page 1 of 2")).toBeVisible();
});

it("waits for the tracked write before admitting a sidebar click", async () => {
  const { library, snapshot } = setup();
  const navigate = vi.fn(() => checkClose());
  render(<aside id="notes-sidebar"><button className="nav" onClick={navigate}>All notes</button></aside>);
  await screen.findByText("Page 1 of 2");
  library.updateMaterial.mockResolvedValue({ snapshot: { ...snapshot, materials: [{ ...snapshot.materials[0]!, note: "x" }] } });
  fireEvent.change(field(), { target: { value: "x" } });
  fireEvent.blur(field());
  fireEvent.click(button("All notes"));
  expect(checkClose()).toBe("working");
  await waitFor(() => expect(navigate).toHaveReturnedWith("allowed"));
  expect(navigate).toHaveBeenCalledOnce();
});
