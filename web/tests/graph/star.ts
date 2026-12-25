import type { NoteGraph } from "../../src/links/contracts";

export const note = (noteId: string, title = noteId, incoming = 0, outgoing = 0) =>
  ({ noteId, title, incoming, outgoing });
/** "open" with `count` neighbors, n00 the most linked. Odd ones link to it; it links to the even ones. */
export function star(count: number): NoteGraph {
  const near = Array.from({ length: count }, (_, i) =>
    note(`n${String(i).padStart(2, "0")}`, undefined, count - i, i % 2));
  return {
    notes: [note("open", "open", Math.floor(count / 2), Math.ceil(count / 2)), ...near],
    links: near.map(({ noteId }) => ({ a: noteId, b: "open" })),
  };
}
