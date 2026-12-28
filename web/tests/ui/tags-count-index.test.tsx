import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Note } from "../../src/domain/contracts";
import type {
  LibrarySnapshot,
  NoteMetadata,
  NotesLibrary,
  Tag,
} from "../../src/library/contracts";
import { TagsView } from "../../src/ui/TagsView";

const updatedAt = "2026-11-11T00:00:00Z";

function tag(id: string, name: string, state: Tag["state"] = "active"): Tag {
  return {
    id,
    name,
    color: null,
    revision: 1,
    createdAt: updatedAt,
    updatedAt,
    state,
    mergedInto: null,
  };
}

function note(
  id: string,
  options: { trashed?: boolean; updatedAt?: string } = {},
): Note {
  return {
    id,
    title: `Note ${id}`,
    document: {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "Body" }] },
      ],
    },
    tags: [],
    createdAt: updatedAt,
    updatedAt: options.updatedAt ?? updatedAt,
    trashedAt: options.trashed ? updatedAt : null,
    revision: 1,
  };
}

function metadata(
  noteId: string,
  tagIds: string[],
  revision = 1,
): NoteMetadata {
  return { noteId, revision, pinned: false, tagIds };
}

/**
 * Counts the work the view does on the snapshot: every read of a list index
 * and every read of a note or a metadata field. A search over a copy of a list
 * reads the same fields, so it is counted as well.
 */
function counted<T extends object>(items: T[]) {
  const reads = { list: 0, fields: 0 };
  const rows = items.map(
    (item) =>
      new Proxy(item, {
        get(target, property, receiver) {
          reads.fields += 1;
          return Reflect.get(target, property, receiver);
        },
      }),
  );
  const proxy = new Proxy(rows, {
    get(target, property, receiver) {
      if (typeof property === "string" && /^\d+$/.test(property)) reads.list += 1;
      return Reflect.get(target, property, receiver);
    },
  });
  return { proxy, reads };
}

function renderTags(value: LibrarySnapshot) {
  return render(
    <TagsView
      library={{} as unknown as NotesLibrary}
      snapshot={value}
      onResult={vi.fn()}
      reload={async () => value}
      onOpenTag={vi.fn()}
    />,
  );
}

/** The count and the last used value of the row of one tag. */
function tagRow(name: string) {
  const row = screen
    .getAllByRole("row")
    .find((item) => within(item).queryAllByText(name).length > 0);
  if (!row) throw new Error(`No tags row for ${name}.`);
  const cells = within(row).getAllByRole("cell");
  return { count: cells[1]?.textContent, last: cells[2]?.textContent };
}

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute("open");
  };
});

describe("tags note counts", () => {
  it("counts the notes of every tag from one index instead of a nested search", () => {
    const tagCount = 8,
      noteCount = 40,
      tags = Array.from({ length: tagCount }, (_, index) =>
        tag(`tag-${index + 1}`, `Tag ${index + 1}`),
      ),
      notes = Array.from({ length: noteCount }, (_, index) =>
        note(`note-${index + 1}`),
      ),
      // The row of a note sits late in the list, so a search that walks the
      // list pays for every row it passes.
      rows = notes
        .map((item, index) =>
          metadata(item.id, [`tag-${(index % tagCount) + 1}`]),
        )
        .reverse(),
      countedNotes = counted(notes),
      countedRows = counted(rows),
      value: LibrarySnapshot = {
        token: { epoch: "epoch-1", revision: 2 },
        notes: countedNotes.proxy,
        tags,
        metadata: countedRows.proxy,
        preferences: { sort: "edited" },
        subjects: [], memberships: [], materials: [], quizzes: [], attempts: [],
      };
    const view = renderTags(value);
    expect(screen.getAllByText("5 notes")).toHaveLength(tagCount);
    // One index reads every metadata field and every note field a small
    // number of times. A nested search reads them again for every tag, even
    // over a copy of the lists.
    expect(countedRows.reads.fields).toBeLessThanOrEqual(noteCount * 6);
    expect(countedNotes.reads.fields).toBeLessThanOrEqual(noteCount * 8);
    // The same bound holds with fewer tags, so the work per tag does not grow.
    const fewerNotes = counted(notes),
      fewerRows = counted(rows),
      fewer: LibrarySnapshot = {
        token: { epoch: "epoch-1", revision: 2 },
        notes: fewerNotes.proxy,
        tags: tags.slice(0, 2),
        metadata: fewerRows.proxy,
        preferences: { sort: "edited" },
        subjects: [], memberships: [], materials: [], quizzes: [], attempts: [],
      };
    view.unmount();
    renderTags(fewer);
    expect(fewerRows.reads.fields).toBeLessThanOrEqual(noteCount * 6);
    expect(fewerNotes.reads.fields).toBeLessThanOrEqual(noteCount * 8);
  });

  it("keeps the counts, the last use and the trashed notes as they are", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 11, 12));
    try {
      const value: LibrarySnapshot = {
        token: { epoch: "epoch-1", revision: 2 },
        notes: [
          note("live", { updatedAt: new Date(2026, 10, 10, 9).toISOString() }),
          note("trashed", {
            trashed: true,
            updatedAt: new Date(2026, 10, 11, 10).toISOString() },
          ),
          note("multi", { updatedAt: new Date(2026, 10, 10, 8).toISOString() }),
          note("fresh", { updatedAt: new Date(2026, 10, 11, 9).toISOString() }),
        ],
        tags: [
          tag("tag-alpha", "Alpha"),
          tag("tag-beta", "Beta"),
          tag("tag-gamma", "Gamma"),
          tag("tag-empty", "Empty"),
          tag("tag-gone", "Gone", "deleted"),
        ],
        metadata: [
          metadata("live", ["tag-alpha"]),
          metadata("trashed", ["tag-alpha"]),
          metadata("multi", ["tag-alpha", "tag-beta"]),
          metadata("multi", ["tag-alpha", "tag-gone"]),
          metadata("fresh", ["tag-gamma"]),
        ],
        preferences: { sort: "edited" },
        subjects: [], memberships: [], materials: [], quizzes: [], attempts: [],
      };
      renderTags(value);
      // The trashed note is the newest one and still leaves the last use of
      // Alpha on yesterday. The note with two rows counts once per tag.
      expect(tagRow("Alpha")).toEqual({
        count: "2 notes",
        last: "Edited yesterday",
      });
      expect(tagRow("Beta")).toEqual({
        count: "1 note",
        last: "Edited yesterday",
      });
      expect(tagRow("Gamma")).toEqual({
        count: "1 note",
        last: "Edited today",
      });
      expect(tagRow("Empty")).toEqual({
        count: "0 notes",
        last: "Not used yet",
      });
      expect(screen.queryByText("Gone")).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("shows no last use for a date it cannot read and for a tag with only trashed notes", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 11, 12));
    try {
      const value: LibrarySnapshot = {
        token: { epoch: "epoch-1", revision: 2 },
        notes: [
          note("unreadable", { updatedAt: "not a date" }),
          note("readable", {
            updatedAt: new Date(2026, 10, 11, 9).toISOString() },
          ),
          note("only-trashed", {
            trashed: true,
            updatedAt: new Date(2026, 10, 11, 10).toISOString() },
          ),
        ],
        tags: [
          tag("tag-unreadable", "Unreadable"),
          tag("tag-broken", "Broken"),
          tag("tag-trashed", "Trashed"),
        ],
        metadata: [
          metadata("unreadable", ["tag-unreadable"]),
          metadata("unreadable", ["tag-broken"]),
          metadata("readable", ["tag-broken"]),
          metadata("only-trashed", ["tag-trashed"]),
        ],
        preferences: { sort: "edited" },
        subjects: [], memberships: [], materials: [], quizzes: [], attempts: [],
      };
      renderTags(value);
      // The note is counted, but its date gives the tag no last use.
      expect(tagRow("Unreadable")).toEqual({
        count: "1 note",
        last: "Not used yet",
      });
      // One unreadable date takes the last use of the whole tag with it.
      expect(tagRow("Broken")).toEqual({
        count: "2 notes",
        last: "Not used yet",
      });
      // Only trashed notes carry the tag, so it has no notes and no last use.
      expect(tagRow("Trashed")).toEqual({
        count: "0 notes",
        last: "Not used yet",
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it("reuses the counts for the same snapshot and rebuilds them for a new one", () => {
    const countedNotes = counted([note("first")]),
      countedRows = counted([metadata("first", ["tag-alpha"])]),
      value: LibrarySnapshot = {
        token: { epoch: "epoch-1", revision: 2 },
        notes: countedNotes.proxy,
        tags: [tag("tag-alpha", "Alpha")],
        metadata: countedRows.proxy,
        preferences: { sort: "edited" },
        subjects: [], memberships: [], materials: [], quizzes: [], attempts: [],
      };
    const view = renderTags(value);
    const reads = countedNotes.reads.fields + countedRows.reads.fields;
    expect(reads).toBeGreaterThan(0);
    view.rerender(
      <TagsView
        library={{} as unknown as NotesLibrary}
        snapshot={value}
        onResult={vi.fn()}
        reload={async () => value}
        onOpenTag={vi.fn()}
      />,
    );
    expect(countedNotes.reads.fields + countedRows.reads.fields).toBe(reads);
    const nextNotes = counted([note("second")]),
      nextRows = counted([metadata("second", ["tag-alpha"])]),
      next: LibrarySnapshot = {
        token: { epoch: "epoch-1", revision: 3 },
        notes: nextNotes.proxy,
        tags: [tag("tag-alpha", "Alpha")],
        metadata: nextRows.proxy,
        preferences: { sort: "edited" },
        subjects: [], memberships: [], materials: [], quizzes: [], attempts: [],
      };
    view.rerender(
      <TagsView
        library={{} as unknown as NotesLibrary}
        snapshot={next}
        onResult={vi.fn()}
        reload={async () => next}
        onOpenTag={vi.fn()}
      />,
    );
    expect(nextNotes.reads.fields + nextRows.reads.fields).toBeGreaterThan(0);
    expect(tagRow("Alpha").count).toBe("1 note");
  });
});
