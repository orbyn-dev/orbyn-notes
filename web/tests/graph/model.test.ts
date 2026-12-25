// @vitest-environment node
import { expect, it } from "vitest";
import { buildModel, countText, matches, radius, shown } from "../../src/graph/model";
import type { LibrarySnapshot } from "../../src/library/contracts";

const note = (noteId: string, title: string, incoming = 0, outgoing = 0) =>
  ({ noteId, title, incoming, outgoing });
const graph = {
  notes: [note("a", "Alpha", 1, 1), note("b", "Beta", 2, 1), note("c", "", 0, 1), note("d", "ملاحظة 🧪")],
  links: [{ a: "a", b: "b" }, { a: "b", b: "c" }],
};
const tag = (id: string, color: string | null, state = "active") => ({ id, name: id, color, state });
const snapshot = {
  tags: [tag("plain", null), tag("blue", "#3b82f6"), tag("gone", "#16a34a", "deleted")],
  metadata: [
    { noteId: "a", tagIds: ["plain", "blue"] },
    { noteId: "b", tagIds: ["gone", "plain"] },
  ],
} as unknown as LibrarySnapshot;

it("numbers notes and ranks the most linked first", () => {
  const model = buildModel(graph, null);
  expect(Array.from(model.links)).toEqual([0, 1, 1, 2]);
  expect(model.neighbors).toEqual([[1], [0, 2], [1], []]);
  expect(model.ranked.map((i) => model.notes[i]!.noteId)).toEqual(["b", "a", "c", "d"]);
  expect(model.notes[2]!.title).toBe("Untitled note");
  expect(model.notes[3]!.title).toBe("ملاحظة 🧪");
});
it("uses the first active tag with a color, then the first active tag", () => {
  const { notes } = buildModel(graph, snapshot);
  expect(notes.map((n) => n.tag)).toEqual([
    { name: "blue", color: "#3b82f6" }, { name: "plain", color: null }, null, null,
  ]);
});
it("hides unlinked notes and says how many are left", () => {
  const model = buildModel(graph, null);
  expect(countText(model, shown(model, false))).toBe("4 notes · 2 links");
  expect(shown(model, true)).toHaveLength(3);
  expect(countText(model, shown(model, true))).toBe("3 of 4 notes · 2 links");
  const one = buildModel({ notes: [note("a", "A")], links: [] }, null);
  expect(countText(one, shown(one, false))).toBe("1 note");
});
it("finds titles in ranked order, ignoring case and outer spaces", () => {
  const model = buildModel(graph, null), all = shown(model, false);
  expect(matches(model, all, " A ").map((i) => model.notes[i]!.title)).toEqual(["Beta", "Alpha"]);
  expect(matches(model, all, "  ")).toEqual([]);
  expect(matches(model, shown(model, true), "🧪")).toEqual([]);
});
it("sizes dots from 3.6 to 16", () => {
  const base = { noteId: "x", title: "x", outgoing: 0, linked: true, tag: null };
  expect(radius({ ...base, incoming: 0 })).toBe(4);
  expect(radius({ ...base, incoming: 9999 })).toBe(16);
  expect(radius({ ...base, incoming: 0, linked: false })).toBe(3.6);
});
