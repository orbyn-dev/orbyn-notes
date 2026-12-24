export type Size = { width: number; height: number };
export type Point = { x: number; y: number };
/** screen = world * scale + (x, y) */
export type Camera = { x: number; y: number; scale: number };
export type Box = { left: number; top: number; right: number; bottom: number };
export type Direction = "left" | "right" | "up" | "down";
export type Label = {
  index: number;
  text: string;
  x: number;
  y: number;
  align: "center" | "left" | "right";
  box: Box;
};
export const MAX_SCALE = 8;
const FIT_SCALE = 2,
  MARGIN = { left: 60, top: 24, right: 60, bottom: 40 };

export function fit(
  positions: Float32Array,
  visible: readonly number[],
  { width, height }: Size,
  margin = MARGIN,
): Camera {
  if (!visible.length) return { x: width / 2, y: height / 2, scale: 1 };
  let left = Infinity,
    top = Infinity,
    right = -Infinity,
    bottom = -Infinity;
  for (const i of visible) {
    const x = positions[i * 2]!,
      y = positions[i * 2 + 1]!;
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  const roomX = Math.max(1, width - margin.left - margin.right),
    roomY = Math.max(1, height - margin.top - margin.bottom),
    scale = Math.min(
      FIT_SCALE,
      roomX / Math.max(right - left, 1e-6),
      roomY / Math.max(bottom - top, 1e-6),
    );
  return {
    scale,
    x: margin.left + roomX / 2 - (scale * (left + right)) / 2,
    y: margin.top + roomY / 2 - (scale * (top + bottom)) / 2,
  };
}

/** The view with one dot in the middle. */
export function centreOn(
  positions: Float32Array,
  index: number,
  { width, height }: Size,
  scale: number,
): Camera {
  return {
    scale,
    x: width / 2 - positions[index * 2]! * scale,
    y: height / 2 - positions[index * 2 + 1]! * scale,
  };
}

export function zoomAt(
  camera: Camera,
  factor: number,
  at: Point,
  minScale: number,
): Camera {
  const scale = Math.min(MAX_SCALE, Math.max(minScale, camera.scale * factor)),
    change = scale / camera.scale;
  return {
    scale,
    x: at.x - (at.x - camera.x) * change,
    y: at.y - (at.y - camera.y) * change,
  };
}

/** Dots shrink with the view when zoomed out, so a large graph stays readable,
 * and grow slowly when zoomed in. */
export function screenRadius(base: number, scale: number): number {
  return Math.max(1, base * (scale < 1 ? scale : Math.sqrt(scale)));
}

/** The dot closest to a point, if its edge is within `reach`. */
export function hit(
  positions: Float32Array,
  visible: readonly number[],
  radii: Float32Array,
  camera: Camera,
  at: Point,
  reach: number,
): number | null {
  let best: number | null = null,
    bestDistance = Infinity;
  for (const i of visible) {
    const distance = Math.hypot(
      positions[i * 2]! * camera.scale + camera.x - at.x,
      positions[i * 2 + 1]! * camera.scale + camera.y - at.y,
    );
    if (distance <= radii[i]! + reach && distance < bestDistance) {
      best = i;
      bestDistance = distance;
    }
  }
  return best;
}

/** The nearest dot in a 90-degree wedge toward `direction`. */
export function nearest(
  positions: Float32Array,
  visible: readonly number[],
  from: number,
  direction: Direction,
): number | null {
  const sign = direction === "left" || direction === "up" ? -1 : 1,
    sideways = direction === "left" || direction === "right",
    x0 = positions[from * 2]!,
    y0 = positions[from * 2 + 1]!;
  let best: number | null = null,
    bestDistance = Infinity;
  for (const i of visible) {
    if (i === from) continue;
    const dx = positions[i * 2]! - x0,
      dy = positions[i * 2 + 1]! - y0,
      along = (sideways ? dx : dy) * sign,
      across = Math.abs(sideways ? dy : dx);
    if (along <= 0 || across > along) continue;
    const distance = Math.hypot(dx, dy);
    if (distance < bestDistance) {
      best = i;
      bestDistance = distance;
    }
  }
  return best;
}

const touches = (a: Box, b: Box) =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/** Top left corner for the hover card: beside its dot, clear of names if it can be. */
export function cardSpot(
  { x, y }: Point,
  radius: number,
  card: Size,
  view: Size,
  names: readonly Box[],
): Point {
  const near = radius + 12,
    middle = x - card.width / 2,
    beside = y - card.height / 2,
    left = x - near - card.width,
    spots: Point[] = [{ x: x + near, y: beside }, { x: left, y: beside }];
  for (const away of [24, 48, 80, 120])
    spots.push(
      { x: x + near, y: y + away },
      { x: left, y: y + away },
      { x: x + near, y: y - away - card.height },
      { x: left, y: y - away - card.height },
      { x: middle, y: y + near + away },
      { x: middle, y: y - near - away - card.height },
    );
  const keep = (value: number, most: number) =>
    Math.max(8, Math.min(value, most));
  let best: Point | null = null,
    fewest = Infinity;
  for (const spot of spots) {
    const at = {
        x: keep(spot.x, view.width - 8 - card.width),
        y: keep(spot.y, view.height - 8 - card.height),
      },
      box = {
        left: at.x,
        top: at.y,
        right: at.x + card.width,
        bottom: at.y + card.height,
      };
    // Pushed back inside, it must not land on its own dot.
    let covered = touches(box, {
      left: x - radius,
      top: y - radius,
      right: x + radius,
      bottom: y + radius,
    })
      ? 100
      : 0;
    for (const name of names) if (touches(box, name)) covered++;
    if (covered >= fewest) continue;
    best = at;
    fewest = covered;
    if (!covered) break;
  }
  return best!;
}

/** Names dots in order. A name that would touch another name, a dot, a blocked
 * box or the edge is left out. The first `must` names may cover other dots, so
 * the main hubs are named even in a crowded graph, but never another name. */
export function placeLabels(input: {
  order: readonly number[];
  positions: Float32Array;
  radii: Float32Array;
  camera: Camera;
  size: Size;
  text(index: number): string;
  measure(text: string): number;
  blocked: readonly Box[];
  limit: number;
  must?: number;
  /** Dots no larger than this may sit under any name. */
  ignore?: number;
}): Label[] {
  const { order, positions, radii, camera, size, limit, must = 0, ignore = 0 } = input,
    taken: Box[] = [...input.blocked],
    labels: Label[] = [],
    dots: { index: number; x: number; y: number; r: number }[] = [];
  for (const index of order) {
    const x = positions[index * 2]! * camera.scale + camera.x,
      y = positions[index * 2 + 1]! * camera.scale + camera.y,
      r = radii[index]!;
    if (x + r > 0 && y + r > 0 && x - r < size.width && y - r < size.height)
      dots.push({ index, x, y, r });
  }
  const solid = ignore ? dots.filter((dot) => dot.r > ignore) : dots;
  const covered = (box: Box, self: number, any: boolean) => {
    let cost = 0;
    for (const { index, x, y, r } of solid)
      if (
        index !== self &&
        x + r > box.left &&
        x - r < box.right &&
        y + r > box.top &&
        y - r < box.bottom
      ) {
        if (any) return r;
        cost += r;
      }
    return cost;
  };
  // Trying every name in a huge library would cost more than the names are worth.
  const tries = Math.min(dots.length, limit * 6);
  for (let n = 0; n < tries && labels.length < limit; n++) {
    const { index, x, y, r } = dots[n]!,
      text = input.text(index),
      width = input.measure(text),
      options = [
        { x, y: y + r + 14, align: "center" },
        { x: x + r + 6, y: y + 4, align: "left" },
        { x: x - r - 6, y: y + 4, align: "right" },
        { x, y: y - r - 7, align: "center" },
      ] as const;
    let best: { cost: number; box: Box; label: Label } | null = null;
    for (const option of options) {
      const left =
          option.align === "center"
            ? option.x - width / 2
            : option.align === "left"
              ? option.x
              : option.x - width,
        box = {
          left,
          top: option.y - 11,
          right: left + width,
          bottom: option.y + 4,
        };
      if (
        box.left < 4 ||
        box.right > size.width - 4 ||
        box.top < 2 ||
        box.bottom > size.height - 4 ||
        taken.some((other) => touches(box, other))
      )
        continue;
      const cost = covered(box, index, n >= must);
      if (cost && n >= must) continue;
      if (!best || cost < best.cost)
        best = { cost, box, label: { index, text, ...option, box } };
      if (!cost) break;
    }
    if (!best) continue;
    taken.push(best.box);
    labels.push(best.label);
  }
  return labels;
}
