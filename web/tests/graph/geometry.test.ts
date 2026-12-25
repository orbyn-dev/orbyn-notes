// @vitest-environment node
import { expect, it } from "vitest";
import { cardSpot, centreOn, fit, hit, nearest, placeLabels, screenRadius, zoomAt } from "../../src/graph/geometry";

const size = { width: 800, height: 600 };
const cross = new Float32Array([0, 0, 100, 0, -100, 0, 0, 100, 0, -100]);
const all = [0, 1, 2, 3, 4];

it("fits every dot inside the margins", () => {
  const camera = fit(cross, all, size);
  for (const i of all) {
    const x = cross[i * 2]! * camera.scale + camera.x, y = cross[i * 2 + 1]! * camera.scale + camera.y;
    expect(x).toBeGreaterThanOrEqual(59.9); expect(x).toBeLessThanOrEqual(740.1);
    expect(y).toBeGreaterThanOrEqual(23.9); expect(y).toBeLessThanOrEqual(560.1);
  }
});
it("fits one dot, stacked dots and no dots with real numbers", () => {
  for (const [positions, visible] of [
    [new Float32Array([5, 5]), [0]], [new Float32Array([5, 5, 5, 5]), [0, 1]], [new Float32Array(), []],
  ] as const) {
    const camera = fit(positions, visible, size);
    expect(Object.values(camera).every(Number.isFinite)).toBe(true);
    expect(camera.scale).toBeGreaterThan(0);
  }
});
it("zooms around the pointer and stops at both limits", () => {
  const start = { x: 100, y: 50, scale: 1 }, at = { x: 300, y: 200 };
  const next = zoomAt(start, 2, at, 0.5);
  expect((at.x - next.x) / next.scale).toBeCloseTo(200);
  expect((at.y - next.y) / next.scale).toBeCloseTo(150);
  expect(zoomAt(start, 1000, at, 0.5).scale).toBe(8);
  expect(zoomAt(start, 0.0001, at, 0.5).scale).toBe(0.5);
});
it("picks the closest visible dot within reach", () => {
  const radii = new Float32Array([4, 4, 4, 4, 4]), camera = { x: 0, y: 0, scale: 1 };
  expect(hit(cross, all, radii, camera, { x: 106, y: 0 }, 4)).toBe(1);
  expect(hit(cross, [0, 2], radii, camera, { x: 106, y: 0 }, 4)).toBeNull();
  expect(hit(cross, all, radii, camera, { x: 50, y: 50 }, 4)).toBeNull();
});
it("moves to the nearest dot in the arrow's direction", () => {
  expect(nearest(cross, all, 0, "right")).toBe(1);
  expect(nearest(cross, all, 0, "left")).toBe(2);
  expect(nearest(cross, all, 0, "down")).toBe(3);
  expect(nearest(cross, all, 0, "up")).toBe(4);
  expect(nearest(cross, all, 1, "right")).toBeNull();
});
it("names important notes first and never overlaps names", () => {
  const input = {
    order: [0, 1], radii: new Float32Array([4, 4]), camera: { x: 400, y: 300, scale: 1 }, size,
    text: () => "A long note title", measure: () => 100, blocked: [], limit: 14,
  };
  const close = placeLabels({ ...input, positions: new Float32Array([0, 0, 10, 0]) });
  expect(close[0]!.index).toBe(0);
  const far = placeLabels({ ...input, positions: new Float32Array([-150, 0, 150, 0]) });
  expect(far.map((label) => label.index)).toEqual([0, 1]);
  expect(placeLabels({ ...input, limit: 1, positions: new Float32Array([-150, 0, 150, 0]) })).toHaveLength(1);
  const covered = [{ left: 0, top: 0, right: 800, bottom: 600 }];
  expect(placeLabels({ ...input, blocked: covered, positions: new Float32Array([0, 0, 10, 0]) })).toEqual([]);
});
it("lets the main hubs cover small dots, but never another name", () => {
  const ring = Float32Array.from({ length: 82 }, (_, k) => {
    const i = k >> 1;
    if (!i) return 0;
    return (k % 2 ? Math.sin : Math.cos)(i * 0.157) * (18 + (i % 4) * 14);
  });
  const order = Array.from({ length: 41 }, (_, i) => i);
  const input = {
    order, positions: ring, radii: new Float32Array(41).fill(4), camera: { x: 400, y: 300, scale: 1 },
    size, text: () => "Daily notes", measure: () => 70, blocked: [], limit: 5,
  };
  expect(placeLabels(input).some((label) => label.index === 0)).toBe(false);
  expect(placeLabels({ ...input, must: 1 })[0]!.index).toBe(0);
  expect(placeLabels({ ...input, ignore: 5 })[0]!.index).toBe(0);
});
it("shrinks dots in a zoomed-out graph, but never below 1 px", () => {
  expect(screenRadius(4, 1)).toBe(4);
  expect(screenRadius(4, 4)).toBe(8);
  expect(screenRadius(4, 0.5)).toBe(2);
  expect(screenRadius(4, 0.01)).toBe(1);
});

it("puts the hover card beside the dot, clear of names, inside the view", () => {
  const view = { width: 400, height: 300 },
    card = { width: 120, height: 60 },
    at = { x: 200, y: 150 };
  expect(cardSpot(at, 5, card, view, [])).toEqual({ x: 217, y: 120 });
  // A name on the right sends it to the left.
  const right = { left: 210, top: 140, right: 280, bottom: 160 };
  expect(cardSpot(at, 5, card, view, [right])).toEqual({ x: 63, y: 120 });
  // Near an edge it stays inside.
  const corner = cardSpot({ x: 396, y: 4 }, 5, card, view, []);
  expect(corner.x + card.width).toBeLessThanOrEqual(392);
  expect(corner.y).toBeGreaterThanOrEqual(8);
  // With names everywhere it still gets a place.
  const everywhere = { left: 0, top: 0, right: 400, bottom: 300 };
  expect(cardSpot(at, 5, card, view, [everywhere])).toEqual({ x: 217, y: 120 });
});
it("puts one dot in the middle", () => {
  expect(centreOn(new Float32Array([0, 0, 100, 50]), 1, size, 2)).toEqual({ scale: 2, x: 200, y: 200 });
});
