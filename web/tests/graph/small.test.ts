// @vitest-environment node
import { expect, it } from "vitest";
import { nearest } from "../../src/graph/geometry";
import { around, smallText, type SmallGraph } from "../../src/graph/small";
import { note, star } from "./star";

const at = ({ positions, ranked }: SmallGraph, j: number) =>
  [positions[ranked[j]! * 2]!, positions[ranked[j]! * 2 + 1]!] as const;

it("keeps only notes one link away, in either direction", () => {
  const small = around({
    notes: ["a", "b", "c", "d"].map((id) => note(id)),
    links: [{ a: "a", b: "b" }, { a: "b", b: "c" }, { a: "c", b: "d" }],
  }, "b")!;
  expect(small.model.notes.map((n) => n.noteId)).toEqual(["a", "b", "c"]);
  expect(small.model.notes[small.open]!.noteId).toBe("b");
  expect(small.total).toBe(2);
});
it("draws no line between two neighbors", () => {
  const small = around({
    notes: ["a", "b", "c"].map((id) => note(id)),
    links: [{ a: "a", b: "b" }, { a: "a", b: "c" }, { a: "b", b: "c" }],
  }, "a")!;
  expect(Array.from(small.model.links)).toEqual([0, 1, 0, 2]);
});
it("has nothing to show without neighbors, or for a note that is not in the graph", () => {
  expect(around({ notes: [note("a"), note("b")], links: [] }, "a")).toBeNull();
  expect(around(star(3), "trashed")).toBeNull();
});
it("shows the 30 most linked of many", () => {
  const small = around(star(46), "open")!;
  expect(small.total).toBe(46);
  expect(small.ranked.map((i) => small.model.notes[i]!.noteId)).toEqual(
    Array.from({ length: 30 }, (_, i) => `n${String(i).padStart(2, "0")}`),
  );
  expect(small.model.notes).toHaveLength(31);
});
it.each([
  [1, "1 linked note", "Small graph, 1 linked note"],
  [3, "3 linked notes", "Small graph, 3 linked notes"],
  [30, "30 linked notes", "Small graph, 30 linked notes"],
  [46, "Showing 30 of 46", "Small graph, 30 of 46 linked notes"],
])("counts %i", (n, text, label) => {
  expect(smallText(around(star(n), "open")!)).toEqual({ text, label });
});
it("uses the places in the approved frame", () => {
  const near = (small: SmallGraph, j: number, x: number, y: number) => {
    expect(at(small, j)[0]).toBeCloseTo(x, 1);
    expect(at(small, j)[1]).toBeCloseTo(y, 1);
  };
  const one = around(star(1), "open")!;
  near(one, 0, 0, -50.96);
  expect(one.positions[one.open * 2 + 1]).toBe(14);
  near(around(star(3), "open")!, 0, 55.92, -61.92);
  near(around(star(9), "open")!, 0, 65.32, -68.44);
});
it("keeps dots apart, inside the box and within reach of the arrow keys", () => {
  for (let n = 1; n <= 30; n++) {
    const { positions, radii, ranked, open } = around(star(n), "open")!;
    for (const i of ranked) {
      expect(Math.abs(positions[i * 2]!) + radii[i]!).toBeLessThan(162);
      expect(Math.abs(positions[i * 2 + 1]!) + radii[i]!).toBeLessThan(98);
      for (const k of [...ranked, open])
        if (k !== i)
          expect(
            Math.hypot(positions[i * 2]! - positions[k * 2]!, positions[i * 2 + 1]! - positions[k * 2 + 1]!),
          ).toBeGreaterThan(radii[i]! + radii[k]!);
    }
    const reached = new Set([open]);
    for (const from of reached)
      for (const way of ["left", "right", "up", "down"] as const) {
        const next = nearest(positions, ranked, from, way);
        if (next !== null) reached.add(next);
      }
    expect(reached.size).toBe(n + 1);
  }
});
