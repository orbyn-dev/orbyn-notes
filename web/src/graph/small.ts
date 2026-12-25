import type { NoteGraph } from "../links/contracts";
import type { Size } from "./geometry";
import { buildModel, radius, type GraphModel } from "./model";

export const SMALL_LIMIT = 30;
/** The box that the places below were drawn for. */
export const SMALL_SIZE: Size = { width: 324, height: 196 };
export type SmallGraph = {
  /** The open note and the neighbors shown, with lines only to the open note. */
  model: GraphModel;
  /** The open note's number in `model`. */
  open: number;
  /** Neighbors shown, most linked first. Never holds `open`. */
  ranked: readonly number[];
  /** All neighbors, shown or not. */
  total: number;
  /** [x0, y0, ...] with (0, 0) at the center of the box. */
  positions: Float32Array;
  radii: Float32Array;
};

/** Neighbor `j` of `count`: an even ring, or for many, six named notes spread
 * around the outside with the rest filling the gaps. */
function place(j: number, count: number): [x: number, y: number] {
  if (count === 1) return [0, -50.96];
  let turn = j / count,
    ring = 1,
    extra = count === 3 ? 0.5 : 0;
  if (count > 8) {
    turn = j < 6 ? j / 6 + 1 / 12 : (j - 5.5) / (count - 6);
    ring = j < 6 ? 1.12 : j % 2 ? 0.52 : 0.74;
    extra = 0;
  }
  const angle = -Math.PI / 2 + 2 * Math.PI * turn + extra;
  return [
    Math.cos(angle) * SMALL_SIZE.width * 0.36 * ring,
    Math.sin(angle) * SMALL_SIZE.height * 0.36 * ring,
  ];
}

export function around(graph: NoteGraph, noteId: string): SmallGraph | null {
  const self = graph.notes.find((note) => note.noteId === noteId),
    ids = new Set<string>();
  if (!self) return null;
  for (const { a, b } of graph.links)
    if (a === noteId) ids.add(b);
    else if (b === noteId) ids.add(a);
  const all = buildModel(
      { notes: graph.notes.filter((note) => ids.has(note.noteId)), links: [] },
      null,
    ),
    chosen = all.ranked.slice(0, SMALL_LIMIT).map((i) => all.notes[i]!),
    count = chosen.length;
  if (!count) return null;
  const model = buildModel(
      {
        notes: [self, ...chosen],
        links: chosen.map((note) => ({ a: noteId, b: note.noteId })),
      },
      null,
    ),
    numbers = new Map(model.notes.map((note, i) => [note.noteId, i])),
    open = numbers.get(noteId)!,
    ranked = chosen.map((note) => numbers.get(note.noteId)!),
    positions = new Float32Array(model.notes.length * 2),
    radii = new Float32Array(model.notes.length);
  positions[open * 2 + 1] = count === 1 ? 14 : 0;
  radii[open] = 8;
  ranked.forEach((i, j) => {
    const size = radius(model.notes[i]!);
    positions.set(place(j, count), i * 2);
    radii[i] =
      count > 8 ? Math.min(j < 6 ? 7 : 4.5, 0.7 * size) : Math.min(10, size);
  });
  return { model, open, ranked, total: all.notes.length, positions, radii };
}

export function smallText({ ranked, total }: SmallGraph): {
  text: string;
  label: string;
} {
  const shown = ranked.length,
    all = `${total.toLocaleString("en")} linked note${total === 1 ? "" : "s"}`;
  return shown === total
    ? { text: all, label: `Small graph, ${all}` }
    : {
        text: `Showing ${shown} of ${total.toLocaleString("en")}`,
        label: `Small graph, ${shown} of ${all}`,
      };
}
