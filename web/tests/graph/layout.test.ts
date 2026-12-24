// @vitest-environment node
import { expect, it } from "vitest";
import { createLayout } from "../../src/graph/layout";

const chain = (count: number) =>
  Uint32Array.from({ length: (count - 1) * 2 }, (_, i) => Math.floor((i + 1) / 2));
const at = (p: Float32Array, i: number) => [p[i * 2]!, p[i * 2 + 1]!] as const;

it("lays the same graph out the same way, with real numbers", () => {
  const run = () => {
    const layout = createLayout({ count: 40, links: chain(40) });
    layout.step(50);
    return layout.positions();
  };
  const first = run();
  expect(first).toHaveLength(80);
  expect(first.every(Number.isFinite)).toBe(true);
  expect(run()).toEqual(first);
});
it("settles a small graph, and an empty library at once", () => {
  expect(createLayout({ count: 40, links: chain(40) }).step(1000)).toBe(true);
  const empty = createLayout({ count: 0, links: new Uint32Array() });
  expect(empty.step(1)).toBe(true);
  expect(empty.positions()).toHaveLength(0);
});
it("keeps placed dots still and starts a new one beside its neighbor", () => {
  const start = new Float32Array([500, 500, 560, 500, NaN, NaN]);
  const layout = createLayout({
    count: 3,
    links: new Uint32Array([0, 1, 1, 2]),
    start,
    movable: new Uint8Array([0, 0, 1]),
  });
  const [x, y] = at(layout.positions(), 2);
  expect(Math.hypot(x - 560, y - 500)).toBeLessThan(60);
  expect(layout.step(1000)).toBe(true);
  const end = layout.positions();
  expect(at(end, 0)).toEqual([500, 500]);
  expect(at(end, 1)).toEqual([560, 500]);
  expect(end.every(Number.isFinite)).toBe(true);
});
it("is settled at once when nothing may move", () => {
  const start = new Float32Array([1, 2, 3, 4]);
  const layout = createLayout({ count: 2, links: new Uint32Array(), start, movable: new Uint8Array(2) });
  expect(layout.step(1)).toBe(true);
  expect(layout.positions()).toEqual(start);
});
