import type { LibrarySnapshot } from "../library/contracts";
import type { NoteGraph } from "../links/contracts";

export type GraphNote = {
  noteId: string;
  /** Never empty. */
  title: string;
  incoming: number;
  outgoing: number;
  /** Has at least one line. */
  linked: boolean;
  tag: { name: string; color: string | null } | null;
};
/** Notes are numbered so that layout and drawing never need an ID or a title. */
export type GraphModel = {
  notes: GraphNote[];
  /** [a0, b0, a1, b1, ...] */
  links: Uint32Array;
  neighbors: readonly (readonly number[])[];
  /** Most linked first. */
  ranked: readonly number[];
};
export const LARGE_LIBRARY = 2000;

function firstTags(snapshot: LibrarySnapshot | null) {
  const active = new Map(
      snapshot?.tags
        .filter((tag) => tag.state === "active")
        .map((tag) => [tag.id, { name: tag.name, color: tag.color }]),
    ),
    result = new Map<string, GraphNote["tag"]>();
  for (const { noteId, tagIds } of snapshot?.metadata ?? []) {
    const tags = tagIds.flatMap((id) => active.get(id) ?? []);
    result.set(noteId, tags.find((tag) => tag.color) ?? tags[0] ?? null);
  }
  return result;
}

export function buildModel(
  graph: NoteGraph,
  snapshot: LibrarySnapshot | null,
): GraphModel {
  // ID order does not change when a note is edited, so the same library starts
  // from the same picture each time.
  const source = [...graph.notes].sort((a, b) =>
      a.noteId < b.noteId ? -1 : a.noteId > b.noteId ? 1 : 0,
    ),
    tags = firstTags(snapshot),
    index = new Map(source.map((note, i) => [note.noteId, i])),
    neighbors: number[][] = source.map(() => []),
    pairs: [number, number][] = [];
  for (const link of graph.links) {
    const a = index.get(link.a),
      b = index.get(link.b);
    if (a === undefined || b === undefined) continue;
    pairs.push(a < b ? [a, b] : [b, a]);
  }
  pairs.sort((x, y) => x[0] - y[0] || x[1] - y[1]);
  for (const [a, b] of pairs) {
    neighbors[a]!.push(b);
    neighbors[b]!.push(a);
  }
  const notes = source.map(
    (note, i): GraphNote => ({
      noteId: note.noteId,
      title: note.title.trim() ? note.title : "Untitled note",
      incoming: note.incoming,
      outgoing: note.outgoing,
      linked: neighbors[i]!.length > 0,
      tag: tags.get(note.noteId) ?? null,
    }),
  );
  const compare = new Intl.Collator().compare;
  return {
    notes,
    links: Uint32Array.from(pairs.flat()),
    neighbors,
    ranked: notes
      .map((_, i) => i)
      .sort(
        (a, b) =>
          notes[b]!.incoming - notes[a]!.incoming ||
          notes[b]!.outgoing - notes[a]!.outgoing ||
          compare(notes[a]!.title, notes[b]!.title) ||
          a - b,
      ),
  };
}

export function shown(
  model: GraphModel,
  hideUnlinked: boolean,
): readonly number[] {
  return hideUnlinked
    ? model.ranked.filter((i) => model.notes[i]!.linked)
    : model.ranked;
}

export function matches(
  model: GraphModel,
  visible: readonly number[],
  query: string,
): readonly number[] {
  const wanted = query.trim().toLocaleLowerCase();
  return wanted
    ? visible.filter((i) =>
        model.notes[i]!.title.toLocaleLowerCase().includes(wanted),
      )
    : [];
}

export function countOf(count: number, noun: "note" | "link"): string {
  return `${count.toLocaleString("en")} ${noun}${count === 1 ? "" : "s"}`;
}

export function countText(
  model: GraphModel,
  visible: readonly number[],
): string {
  const links = model.links.length / 2,
    notes = countOf(model.notes.length, "note");
  return (
    (visible.length === model.notes.length
      ? notes
      : `${visible.length.toLocaleString("en")} of ${notes}`) +
    (links ? ` · ${countOf(links, "link")}` : "")
  );
}

/** Dot size grows with the number of notes linking to it, up to a limit. */
export function radius(note: GraphNote): number {
  return note.linked ? Math.min(16, 4 + 2.2 * Math.sqrt(note.incoming)) : 3.6;
}
