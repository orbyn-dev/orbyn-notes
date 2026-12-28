import type { Camera } from "./geometry";
import type { LayoutInput } from "./layout";
import type { GraphModel } from "./model";

/** What Graph remembers while the app is open. It holds titles, so the
 * workspace drops it whenever the library locks, closes or changes. */
export type GraphMemory = {
  /** null keeps everything in view. */
  camera: Camera | null;
  /** A note to open on. The view stays with it until the dots stop. */
  centre: string | null;
  /** null lets the size of the library decide. */
  hideUnlinked: boolean | null;
  colourByTag: boolean;
  filter?: { hidden: string[]; target?: string; only?: boolean };
  /** The view a note was opened from, so that a phone comes back to it. */
  resume: "graph" | "list" | null;
  last: { model: GraphModel; positions: Float32Array; settled: boolean } | null;
};
export const newMemory = (): GraphMemory => ({
  camera: null,
  centre: null,
  hideUnlinked: null,
  colourByTag: false,
  resume: null,
  last: null,
});

/** Either the places to reuse, or the layout to run so that only new notes and
 * notes whose links changed can move. */
export function continueFrom(
  last: GraphMemory["last"],
  model: GraphModel,
): { positions: Float32Array; layout?: undefined } | { layout: LayoutInput; positions?: undefined } {
  const count = model.notes.length,
    { links } = model;
  if (model.groups) {
    if (last?.model === model) return { positions: last.positions };
    return { layout: { count, links, groups: model.groups } };
  }
  if (!last || last.model.groups) return { layout: { count, links } };
  const before = new Map(last.model.notes.map((note, i) => [note.noteId, i])),
    start = new Float32Array(count * 2).fill(NaN),
    movable = new Uint8Array(count);
  model.notes.forEach((note, i) => {
    const old = before.get(note.noteId);
    if (old === undefined) {
      movable[i] = 1;
      return;
    }
    start[i * 2] = last.positions[old * 2]!;
    start[i * 2 + 1] = last.positions[old * 2 + 1]!;
    const was = last.model.neighbors[old]!,
      now = model.neighbors[i]!;
    // Notes are numbered in ID order, so equal neighbors are in equal order.
    if (
      !last.settled ||
      was.length !== now.length ||
      was.some((n, k) => last.model.notes[n]!.noteId !== model.notes[now[k]!]!.noteId)
    )
      movable[i] = 1;
  });
  return movable.includes(1)
    ? { layout: { count, links, start, movable, ...(!last.settled && { restart: true }) } }
    : { positions: start };
}
