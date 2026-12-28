import type { LibrarySnapshot, Subject } from "../library/contracts";
import type { NoteGraph } from "../links/contracts";

export type GraphNote = {
  noteId: string;
  /** Never empty. */
  title: string;
  incoming: number;
  outgoing: number;
  /** Has at least one line. */
  linked: boolean;
  subject?: Subject;
  topic?: string;
  connections?: number;
  tag: { name: string; color: string | null } | null;
};
/** Notes are numbered so that layout and drawing never need an ID or a title. */
export type GraphModel = {
  notes: GraphNote[];
  subjects?: Subject[];
  /** Ranked note indices per subject, then unfiled. */
  groups?: number[][];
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
  const subjects = snapshot?.subjects?.filter(s => s.state === "active").sort((a,b) => a.order - b.order);
  const groups = subjects?.length ? Array.from({ length: subjects.length + 1 }, (): number[] => []) : undefined;
  const filing = new Map<number, { subject: Subject; topic?: string }>();
  if (groups && snapshot && subjects) {
    const active = new Map(subjects.map(subject => [subject.id, subject]));
    const topics = new Map(subjects.flatMap(s => s.topics.map(t => [t.id, t.name] as const)));
    for (const { noteId, subjectId, topicId } of snapshot.memberships) {
      const i = index.get(noteId), subject = active.get(subjectId);
      if (i !== undefined && subject)
        filing.set(i, { subject, topic: topicId ? topics.get(topicId) : undefined });
    }
  }
  for (const link of graph.links) {
    const a = index.get(link.a),
      b = index.get(link.b);
    if (a === undefined || b === undefined) continue;
    if (groups && filing.get(a)?.subject !== filing.get(b)?.subject) continue;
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
  // NoteGraph supplies undirected pairs. Directional totals cannot be
  // apportioned across subjects, so this view uses connection counts.
  const ranked = notes
      .map((_, i) => i)
      .sort(
        (a, b) =>
          (groups
            ? neighbors[b]!.length - neighbors[a]!.length
            : notes[b]!.incoming - notes[a]!.incoming ||
              notes[b]!.outgoing - notes[a]!.outgoing) ||
          compare(notes[a]!.title, notes[b]!.title) ||
          a - b,
      );
  if (groups && subjects) {
    const order = new Map(subjects.map((s,i) => [s, i]));
    for (const i of ranked) {
      const entry = filing.get(i), subject = entry?.subject;
      notes[i]!.subject = subject;
      notes[i]!.topic = entry?.topic;
      notes[i]!.connections = neighbors[i]!.length;
      groups[subject ? order.get(subject)! : subjects.length]!.push(i);
    }
  }
  return { notes, links: Uint32Array.from(pairs.flat()), neighbors, ranked, ...(groups && { subjects, groups }) };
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

export function countOf(count: number, noun: "note" | "link" | "connection" | "subject"): string {
  return `${count.toLocaleString("en")} ${noun}${count === 1 ? "" : "s"}`;
}

export function countText(
  model: GraphModel,
  visible: readonly number[],
  selected = model.subjects?.length,
): string {
  if (model.subjects) {
    const total = model.subjects.length;
    const connections = visible.reduce((sum, i) => sum + model.neighbors[i]!.length, 0) / 2;
    return (selected === total ? "" : `${selected} of `) + countOf(total, "subject") +
      ` · ${countOf(visible.length, "note")} · ${countOf(connections, "connection")}`;
  }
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
  return note.linked ? Math.min(16, 4 + 2.2 * Math.sqrt(note.connections ?? note.incoming)) : 3.6;
}
