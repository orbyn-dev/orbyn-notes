// @vitest-environment node
import { expect, it } from "vitest";
import { continueFrom } from "../../src/graph/memory";
import { buildModel } from "../../src/graph/model";

const model = (ids: string[], links: [string, string][] = []) =>
  buildModel({
    notes: ids.map((noteId) => ({ noteId, title: noteId, incoming: 0, outgoing: 0 })),
    links: links.map(([a, b]) => ({ a, b })),
  }, null);
const last = {
  model: model(["a", "b", "d"], [["a", "b"]]),
  positions: new Float32Array([1, 1, 2, 2, 4, 4]),
  settled: true,
};

it("starts fresh without a remembered graph", () => {
  expect(continueFrom(null, last.model)).toEqual({ layout: { count: 3, links: last.model.links } });
});
it("reuses places when nothing changed, even if a title did", () => {
  expect(continueFrom(last, model(["a", "b", "d"], [["a", "b"]]))).toEqual({ positions: last.positions });
});
it("moves only a new link's two notes", () => {
  const { layout } = continueFrom(last, model(["a", "b", "d"], [["a", "b"], ["b", "d"]]));
  expect(Array.from(layout!.movable!)).toEqual([0, 1, 1]);
  expect(layout!.start).toEqual(last.positions);
});
it("places a new note and keeps the others through renumbering", () => {
  const { layout } = continueFrom(last, model(["a", "b", "c", "d"], [["a", "b"], ["c", "d"]]));
  expect(Array.from(layout!.start!)).toEqual([1, 1, 2, 2, NaN, NaN, 4, 4]);
  expect(Array.from(layout!.movable!)).toEqual([0, 0, 1, 1]);
});
it("needs no layout when an unlinked note goes away", () => {
  expect(continueFrom(last, model(["a", "b"], [["a", "b"]]))).toEqual({ positions: new Float32Array([1, 1, 2, 2]) });
});
it("carries on moving a graph that had not settled", () => {
  const { layout } = continueFrom({ ...last, settled: false }, last.model);
  expect(Array.from(layout!.movable!)).toEqual([1, 1, 1]);
  expect(layout!.restart).toBe(true);
});
