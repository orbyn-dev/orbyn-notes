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

it("arranges an interrupted graph as fully as a new one", () => {
  // A chain: tangled if it stops early, stretched out when arranged.
  const count = 120, links = new Uint32Array(Array.from({ length: count - 1 }, (_, i) => [i, i + 1]).flat());
  const mean = (at: Float32Array) => {
    let sum = 0;
    for (let i = 0; i < links.length; i += 2)
      sum += Math.hypot(at[links[i]! * 2]! - at[links[i + 1]! * 2]!, at[links[i]! * 2 + 1]! - at[links[i + 1]! * 2 + 1]!);
    return sum / (count - 1);
  };
  const run = (input: Parameters<typeof createLayout>[0]) => {
    const layout = createLayout(input);
    while (!layout.step(50));
    return layout.positions();
  };
  const early = createLayout({ count, links });
  early.step(1);
  const start = early.positions(), movable = new Uint8Array(count).fill(1);
  const again = createLayout({ count, links, start, movable, restart: true });
  // A gentle nudge settles in fewer steps than a full arrangement.
  expect(again.step(250)).toBe(false);
  expect(mean(run({ count, links, start, movable, restart: true }))).toBeLessThan(mean(run({ count, links })) * 1.1);
});

it("separates subject circles and unfiled dots repeatably", () => {
  const run = () => createLayout({
    count: 6, links: new Uint32Array(), groups: [[0, 1, 2], [3, 4], [5]],
  }).positions();
  const p = run();
  expect(run()).toEqual(p);
  const distance = (a: number, b: number) =>
    Math.hypot(at(p,a)[0] - at(p,b)[0], at(p,a)[1] - at(p,b)[1]);
  const radius = distance(6, 7) / Math.sqrt(8);
  expect(distance(0, 2)).toBeLessThan(radius);
  expect(distance(0, 3)).toBeGreaterThan(2 * radius);
  expect(Math.min(distance(0, 5), distance(3, 5))).toBeGreaterThan(radius);
});
