import {
  forceLink,
  forceManyBody,
  forceSimulation,
  forceX,
  forceY,
  type SimulationNodeDatum,
} from "d3-force";

/** Positions are [x0, y0, x1, y1, ...]. */
export type LayoutInput = {
  count: number;
  groups?: number[][];
  links: Uint32Array;
  /** Earlier positions. NaN marks a new dot. */
  start?: Float32Array;
  /** With `start`: 1 may move, 0 stays exactly where it is. */
  movable?: Uint8Array;
  /** With `start`: arrange fully, since the earlier run was cut short. */
  restart?: boolean;
};
export type Layout = {
  step(ticks: number): boolean;
  positions(): Float32Array;
};
const DISTANCE = 30;

function placed({ count, links, start, movable }: LayoutInput) {
  const nodes: SimulationNodeDatum[] = Array.from({ length: count }, () => ({}));
  if (!start) return nodes;
  nodes.forEach((node, i) => {
    const x = start[i * 2]!,
      y = start[i * 2 + 1]!;
    if (Number.isNaN(x) || Number.isNaN(y)) return;
    node.x = x;
    node.y = y;
    if (!movable?.[i]) {
      node.fx = x;
      node.fy = y;
    }
  });
  // A new dot starts beside a neighbor that already has a place.
  for (let i = 0; i < links.length; i += 2)
    for (const [from, to] of [
      [links[i]!, links[i + 1]!],
      [links[i + 1]!, links[i]!],
    ] as const) {
      const known = nodes[from]!,
        added = nodes[to]!;
      if (added.x !== undefined || known.x === undefined) continue;
      const angle = to * 2.4;
      added.x = known.x + Math.cos(angle) * DISTANCE;
      added.y = known.y! + Math.sin(angle) * DISTANCE;
    }
  return nodes;
}

export function createLayout(input: LayoutInput): Layout {
  if (input.groups) return clusters(input.count, input.groups);
  const { count, links, start, movable, restart } = input,
    nodes = placed(input),
    edges = Array.from({ length: links.length / 2 }, (_, i) => ({
      source: links[i * 2]!,
      target: links[i * 2 + 1]!,
    }));
  const simulation = forceSimulation(nodes)
    .force("link", forceLink(edges).distance(DISTANCE))
    .force("charge", forceManyBody().strength(-40).distanceMax(600))
    .force("x", forceX().strength(0.05))
    .force("y", forceY().strength(0.05))
    .stop();
  if (start && !restart) simulation.alpha(0.3);
  const still = count === 0 || (!!start && !movable?.includes(1)),
    settled = () => still || simulation.alpha() < simulation.alphaMin();
  return {
    step(ticks) {
      for (let i = 0; i < ticks && !settled(); i++) simulation.tick();
      return settled();
    },
    positions() {
      const out = new Float32Array(count * 2);
      nodes.forEach((node, i) => {
        out[i * 2] = node.x!;
        out[i * 2 + 1] = node.y!;
      });
      return out;
    },
  };
}

// Append two opposite corners per group for fitting and painting. The last
// group reserves space for unfiled dots but never gets a circle or label.
function clusters(count: number, groups: number[][]): Layout {
  const points = new Float32Array(count * 2 + groups.length * 4);
  const occupied = groups.map((_, i) => i).filter(i => groups[i]!.length);
  const columns = Math.ceil(Math.sqrt(occupied.length));
  const radius = (i: number) => Math.max(103, 34 * Math.sqrt(groups[i]!.length) + 26);
  let top = 0;
  for (let row = 0; row < occupied.length; row += columns) {
    const line = occupied.slice(row, row + columns);
    const half = Math.max(...line.map(radius));
    let left = -line.reduce((sum, i) => sum + radius(i) + 15.8, 0);
    for (const i of line) {
      const r = radius(i), x = left + r + 15.8, y = top + half;
      points.set([x - r, y - r, x + r, y + r], count * 2 + i * 4);
      // A hub in the middle, then evenly spaced rings in rank order.
      const group = groups[i]!;
      points.set([x, y], group[0]! * 2);
      const rings = Math.ceil((Math.sqrt(1 + 4 * (group.length - 1) / 3) - 1) / 2);
      let next = 1;
      for (let ring = 1; ring <= rings; ring++) {
        const n = Math.min(6 * ring, group.length - next);
        const distance = (r - 34) * ring / rings;
        for (let j = 0; j < n; j++) {
          const angle = (j + 0.5) * 2 * Math.PI / n;
          points.set([x + distance * Math.cos(angle), y + distance * Math.sin(angle)], group[next++]! * 2);
        }
      }
      left += 2 * r + 31.6;
    }
    top += half * 2 + 38;
  }
  return { step: () => true, positions: () => points };
}
