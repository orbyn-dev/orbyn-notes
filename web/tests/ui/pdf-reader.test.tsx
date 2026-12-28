import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useImperativeHandle, type Ref } from "react";
import { afterEach, expect, it, vi } from "vitest";
import type { LibrarySnapshot } from "../../src/library/contracts";
import { PdfOpenError, type OpenPdf } from "../../src/pdf/contracts";
import { SubjectView } from "../../src/ui/SubjectView";
import { subjectStubs } from "./subject-stubs";

const openPdf = vi.fn<OpenPdf>();
const flush = vi.fn(async () => true);
vi.mock("../../src/pdf/engine", () => ({ openPdf }));
vi.mock("../../src/ui/PdfNotes", () => ({
  PdfNotes({ ref }: { ref: Ref<{ flush: typeof flush }> }) {
    useImperativeHandle(ref, () => ({ flush }));
    return <textarea aria-label="Draft" />;
  },
}));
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
  const props = { subjectId: "s", library, snapshot, onSnapshot: vi.fn(), onOpen: vi.fn(), onNewNote: vi.fn() };
  const view = render(<SubjectView {...props} />);
  fireEvent.click(screen.getByText("Materials"));
  expect(library.readPdf).not.toHaveBeenCalled();
  fireEvent.click(button("Open Book"));
  return { draw, close, remove: () => view.rerender(<SubjectView {...props} snapshot={{ ...snapshot, materials: [] }} />) };
}

it("keeps drafts and page position, gates Back on flush and restores row focus", async () => {
  const { draw, close } = setup();
  await screen.findByText("Page 1 of 2");
  expect(button("Previous page")).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Draft"), { target: { value: "Keep" } });
  fireEvent.keyDown(screen.getByRole("region", { name: "PDF" }), { key: "PageDown" });
  fireEvent.click(button("Notes"));
  fireEvent.click(button("PDF"));
  expect(screen.getByText("Page 2 of 2")).toBeVisible();
  expect(button("Next page")).toBeDisabled();
  fireEvent.click(button("Zoom in"));
  await waitFor(() => expect(draw).toHaveBeenCalledWith(expect.objectContaining({ width: 500 })));
  flush.mockResolvedValueOnce(false);
  fireEvent.click(button("Biology"));
  await waitFor(() => expect(screen.getByDisplayValue("Keep")).toBeVisible());
  expect(close).not.toHaveBeenCalled();
  fireEvent.click(button("Biology"));
  await waitFor(() => expect(button("Open Book")).toHaveFocus());
  expect(close).toHaveBeenCalledOnce();
});

it("keeps notes usable on error, retries and releases the file on removal", async () => {
  openPdf.mockRejectedValueOnce(new PdfOpenError("unavailable"));
  const { close, remove } = setup();
  await screen.findByText(/needs a connection/);
  expect(screen.getByLabelText("Draft")).toBeEnabled();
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
