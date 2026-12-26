import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Note, NoteDocument, NotesStore } from "../../src/domain/contracts";
import { RevisionConflictError } from "../../src/domain/contracts";
import { validateNoteInput } from "../../src/domain/validation";
import { NoteEditor } from "../../src/ui/NoteEditor";
vi.mock("../../src/ui/RichEditor", () => ({ RichEditor: () => <div /> }));
const note: Note = { id: "n", title: "Draft", document: { type: "doc", content: [{ type: "paragraph" }] }, tags: [], createdAt: "2026-01-01", updatedAt: "2026-01-01", revision: 1, trashedAt: null };
function setup(create: NotesStore["create"]) {
  const store = { create, update: vi.fn().mockRejectedValue(new Error("save failed")) } as unknown as NotesStore;
  const onTrash = vi.fn(), onExport = vi.fn();
  render(<NoteEditor note={note} store={store} onSaved={vi.fn()} onBack={vi.fn()} onTrash={onTrash} onExport={onExport} />);
  return { onTrash, onExport };
}
const open = () => fireEvent.click(screen.getByRole("button", { name: "Note menu" }));
describe("note actions", () => {
  it("renames by focusing the title, keeps pending-save actions available, and guards a failed save", async () => {
    const { onTrash, onExport } = setup(vi.fn());
    open(); fireEvent.click(screen.getByRole("menuitem", { name: "Rename" }));
    const title = screen.getByRole("textbox", { name: "Note title" });
    expect(title).toHaveFocus();
    fireEvent.change(title, { target: { value: "Unsaved" } });
    open();
    expect(screen.getByRole("menuitem", { name: "Duplicate" })).toBeEnabled();
    expect(screen.getByRole("menuitem", { name: "Export Markdown" })).toBeEnabled();
    fireEvent.click(screen.getByRole("menuitem", { name: "Move to Trash" }));
    expect(onTrash).not.toHaveBeenCalled();
    expect(onExport).not.toHaveBeenCalled();
    expect(await screen.findByText(/Save or copy your text before leaving/)).toBeVisible();
  });
  it("prevents a second pending duplicate and permits retry after failure", async () => {
    let fail!: (error: Error) => void;
    const create = vi.fn().mockImplementationOnce(() => new Promise((_, reject) => { fail = reject; })).mockRejectedValue(new Error("again"));
    setup(create);
    open(); fireEvent.click(screen.getByRole("menuitem", { name: "Duplicate" }));
    open(); expect(screen.getByRole("menuitem", { name: "Duplicate" })).toBeDisabled();
    expect(create).toHaveBeenCalledTimes(1);
    fail(new Error("copy failed"));
    await screen.findByText("copy failed");
    await waitFor(() => expect(screen.getByRole("menuitem", { name: "Duplicate" })).toBeEnabled());
    fireEvent.click(screen.getByRole("menuitem", { name: "Duplicate" }));
    await waitFor(() => expect(create).toHaveBeenCalledTimes(2));
  });
});
const body: NoteDocument = {
  type: "doc",
  content: [
    { type: "paragraph", content: [{ type: "text", text: "Body kept" }] },
  ],
};
function duplicateFixture(title: string) {
  const source: Note = {
    id: "source",
    title,
    document: body,
    tags: ["Ideas", "trip"],
    createdAt: "2026-01-01",
    updatedAt: "2026-01-01",
    revision: 1,
    trashedAt: null,
  };
  // The library store validates every create with the same note input rule.
  const create = vi.fn(
    async (input: { title: string; document: NoteDocument; tags: string[] }) => {
      const checked = validateNoteInput(input);
      return { ...source, ...checked, id: "copy", revision: 1 };
    },
  );
  const store = {
    create,
    update: vi.fn().mockRejectedValue(new Error("save failed")),
  } as unknown as NotesStore;
  const onSaved = vi.fn<(note: Note) => void>();
  render(
    <NoteEditor
      note={source}
      store={store}
      onSaved={onSaved}
      onBack={vi.fn()}
      onTrash={vi.fn()}
      onExport={vi.fn()}
    />,
  );
  return { create, onSaved };
}
async function duplicate(title: string) {
  const fixture = duplicateFixture(title);
  open();
  fireEvent.click(screen.getByRole("menuitem", { name: "Duplicate" }));
  await waitFor(() => expect(fixture.onSaved).toHaveBeenCalled());
  return fixture;
}
describe("duplicate titles", () => {
  it("creates a valid copy when the title is already at the length limit", async () => {
    const { create, onSaved } = await duplicate("A".repeat(500));
    const input = create.mock.calls[0]![0];
    expect(input.title.length).toBeLessThanOrEqual(500);
    expect(input.title.endsWith(" (copy)")).toBe(true);
    expect(input.document).toEqual(body);
    expect(input.tags).toEqual(["Ideas", "trip"]);
    const copy = onSaved.mock.calls[0]![0];
    expect(copy.document).toEqual(body);
    expect(copy.tags).toEqual(["Ideas", "trip"]);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
  it("keeps the copy title of a normal title", async () => {
    const { create } = await duplicate("Trip plan");
    expect(create.mock.calls[0]![0].title).toBe("Trip plan (copy)");
  });
  it("keeps the copy title of an empty title", async () => {
    const { create } = await duplicate("");
    expect(create.mock.calls[0]![0].title).toBe("Untitled note (copy)");
  });
  it("does not leave a dangling space before the copy suffix", async () => {
    const { create } = await duplicate(`abc${" ".repeat(490)}${"B".repeat(7)}`);
    const title = create.mock.calls[0]![0].title;
    expect(title).toBe("abc (copy)");
    expect(title.length).toBeLessThanOrEqual(500);
  });
});
async function conflictCopy(title: string) {
  const source: Note = {
    id: "source",
    title: "Draft",
    document: body,
    tags: ["Ideas", "trip"],
    createdAt: "2026-01-01",
    updatedAt: "2026-01-01",
    revision: 1,
    trashedAt: null,
  };
  const create = vi.fn(
    async (input: { title: string; document: NoteDocument; tags: string[] }) => {
      const checked = validateNoteInput(input);
      return { ...source, ...checked, id: "copy", revision: 1 };
    },
  );
  const update = vi
    .fn()
    .mockRejectedValue(
      new RevisionConflictError({ ...source, revision: 2 }, source),
    );
  const store = { create, update } as unknown as NotesStore;
  const onSaved = vi.fn<(note: Note) => void>();
  render(
    <NoteEditor
      note={source}
      store={store}
      onSaved={onSaved}
      onBack={vi.fn()}
      onTrash={vi.fn()}
      onExport={vi.fn()}
    />,
  );
  fireEvent.change(screen.getByRole("textbox", { name: "Note title" }), {
    target: { value: title },
  });
  fireEvent.click(
    await screen.findByRole("button", { name: "Save draft as a copy" }, { timeout: 3000 }),
  );
  await waitFor(() => expect(onSaved).toHaveBeenCalled());
  return { create, onSaved };
}
describe("conflict copy titles", () => {
  it("creates a valid conflict copy when the title is at the length limit", async () => {
    const { create, onSaved } = await conflictCopy("A".repeat(500));
    const input = create.mock.calls[0]![0];
    expect(input.title.length).toBeLessThanOrEqual(500);
    expect(input.title.endsWith(" (conflict copy)")).toBe(true);
    expect(input.document).toEqual(body);
    expect(input.tags).toEqual(["Ideas", "trip"]);
    const copy = onSaved.mock.calls[0]![0];
    expect(copy.document).toEqual(body);
    expect(copy.tags).toEqual(["Ideas", "trip"]);
  });
  it("keeps the conflict copy title of a normal title", async () => {
    const { create } = await conflictCopy("Trip plan");
    expect(create.mock.calls[0]![0].title).toBe("Trip plan (conflict copy)");
  });
});
