import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createRef } from "react";
import { expect, it, vi } from "vitest";
import { CLOCK_BEHIND, ClockBehindError } from "../../src/data/stage";
import { LibraryConflictError, type LibrarySnapshot } from "../../src/library/contracts";
import { PdfNotes, type PdfNotesHandle } from "../../src/ui/PdfNotes";

const item = { kind: "pdf" as const, id: "p", subjectId: "bio", title: "Cells", note: "",
  topicId: null, size: 12, revision: 1, createdAt: "", updatedAt: "" };
function snapshot(note: string, revision: number) {
  return { token: { epoch: "e", revision }, materials: [{ ...item, note, revision }] } as LibrarySnapshot;
}
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
function setup(canQuote = true) {
  const ref = createRef<PdfNotesHandle>();
  const read = vi.fn(), updateMaterial = vi.fn(), onDirty = vi.fn(), onPage = vi.fn();
  updateMaterial.mockImplementation(async (_, input, token) => ({ snapshot: snapshot(input.note, token.revision + 1) }));
  const pane = (data: LibrarySnapshot) => <PdfNotes ref={ref} item={item} snapshot={data}
    library={{ read, updateMaterial }} onSnapshot={vi.fn()} onDirty={onDirty} onStatus={vi.fn()}
    page={2} pages={3} quote={() => "ATP"} canQuote={canQuote} onPage={onPage} />;
  const { unmount, rerender } = render(pane(snapshot("", 1)));
  const field = screen.getByLabelText<HTMLTextAreaElement>("Notes on this PDF");
  const edit = (value: string) => fireEvent.change(field, { target: { value } });
  const flush = () => act(async () => await ref.current!.flush());
  return { field, edit, flush, read, updateMaterial, onDirty, onPage, unmount,
    refresh: (data: LibrarySnapshot) => rerender(pane(data)) };
}

it("inserts at the caret and links only distinct pages in mention order", async () => {
  const { field, edit, onPage, flush } = setup();
  edit("ab Page 1 Page 0 Page 4 Page 1");
  field.setSelectionRange(1, 1);
  click("Page link");
  expect(field.selectionStart).toBe("a\nPage 2: ".length);
  expect(field.value).toBe("a\nPage 2: \nb Page 1 Page 0 Page 4 Page 1");
  field.setSelectionRange(0, 0);
  click("Quote in notes");
  expect(field.value.startsWith("Page 2: “ATP”\na")).toBe(true);
  expect(screen.getAllByRole("button", { name: /^Page \d/ }).map(b => b.textContent)).toEqual(["Page 2", "Page 1"]);
  click("Page 1");
  expect(onPage).toHaveBeenCalledWith(1);
  await flush();
});

it("checks a newer parent snapshot before saving on focus exit", async () => {
  const { edit, field, refresh, updateMaterial, flush } = setup();
  edit("draft");
  refresh(snapshot("", 7));
  fireEvent.blur(field);
  await waitFor(() => expect(updateMaterial).toHaveBeenCalledOnce());
  expect(updateMaterial.mock.calls[0]?.[2]).toEqual({ epoch: "e", revision: 7 });
  edit("second");
  refresh(snapshot("elsewhere", 9));
  expect(await flush()).toBe(false);
  expect(field.value).toBe("second");
  expect(updateMaterial).toHaveBeenCalledOnce();
  click("Load the other version");
  expect(await flush()).toBe(true);
  expect(field.value).toBe("elsewhere");
});

it("warns instead of truncating and flushes on unmount", async () => {
  const { edit, field, unmount, updateMaterial } = setup(false);
  expect(screen.getByText("Quote in notes").hasAttribute("disabled")).toBe(true);
  edit("a".repeat(1999));
  click("Page link");
  expect(screen.getByText(/won’t fit/)).toBeTruthy();
  expect(field.value).toHaveLength(1999);
  unmount();
  await waitFor(() => expect(updateMaterial).toHaveBeenCalledOnce());
});

it("debounces and drains edits during a write with the returned token", async () => {
  const { edit, flush, updateMaterial, onDirty } = setup();
  let finish!: () => void;
  updateMaterial.mockReturnValueOnce(new Promise(resolve => {
    finish = () => resolve({ snapshot: snapshot("first", 2) });
  }));
  edit("f");
  edit("first");
  expect(updateMaterial).not.toHaveBeenCalled();
  await waitFor(() => expect(updateMaterial).toHaveBeenCalledOnce(), { timeout: 2000 });
  edit("second");
  expect(onDirty).toHaveBeenLastCalledWith(true);
  expect(updateMaterial).toHaveBeenCalledOnce();
  finish();
  expect(await flush()).toBe(true);
  expect(updateMaterial.mock.calls[1]?.slice(1, 3)).toEqual([
    expect.objectContaining({ note: "second" }), { epoch: "e", revision: 2 },
  ]);
  expect(onDirty).toHaveBeenLastCalledWith(false);
});

it("retries unrelated conflicts with fresh metadata and keeps a failed draft", async () => {
  const { edit, read, flush, updateMaterial, field } = setup();
  const fresh = snapshot("", 4);
  Object.assign(fresh.materials[0]!, { title: "New", topicId: "a" });
  updateMaterial.mockRejectedValueOnce(new LibraryConflictError(fresh)).mockRejectedValueOnce(new ClockBehindError());
  read.mockResolvedValue({ mode: "ready", snapshot: fresh });
  edit("mine");
  expect(await flush()).toBe(false);
  expect(screen.getByText(CLOCK_BEHIND)).toBeTruthy();
  expect(field.value).toBe("mine");
  expect(updateMaterial.mock.calls[1]?.slice(1, 3)).toEqual([
    { kind: "pdf", subjectId: "bio", title: "New", topicId: "a", note: "mine" }, fresh.token,
  ]);
  click("Retry");
  expect(await flush()).toBe(true);
});

it.each(["Keep mine", "Load the other version"])("requires a choice for competing notes — %s", async choice => {
  const { edit, read, flush, field, updateMaterial } = setup();
  const fresh = snapshot("theirs", 2);
  updateMaterial.mockRejectedValueOnce(new LibraryConflictError(fresh));
  read.mockResolvedValue({ mode: "ready", snapshot: fresh });
  edit("mine");
  expect(await flush()).toBe(false);
  expect(field.value).toBe("mine");
  expect(updateMaterial).toHaveBeenCalledOnce();
  click(choice);
  expect(await flush()).toBe(true);
  expect(field.value).toBe(choice === "Keep mine" ? "mine" : "theirs");
  expect(updateMaterial).toHaveBeenCalledTimes(choice === "Keep mine" ? 2 : 1);
});
