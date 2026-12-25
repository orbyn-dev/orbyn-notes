import { screenRadius, type Camera, type Label, type Size } from "./geometry";
import type { GraphModel } from "./model";

export type Palette = {
  page: string;
  dot: string;
  line: string;
  strong: string;
  text: string;
  ring: string;
  tagEdge: string;
  font: string;
};
export type Scene = {
  model: GraphModel;
  positions: Float32Array;
  visible: readonly number[];
  /** 1 for each visible note. */
  shown: Uint8Array;
  radii: Float32Array;
  camera: Camera;
  size: Size;
  density: number;
  palette: Palette;
  /** Notes at full strength. null means all of them. */
  lit: ReadonlySet<number> | null;
  /** With `lit`: only lines from this note stay strong. */
  center: number | null;
  /** The note the person has open, always drawn strong. */
  open: number | null;
  /** 0 to 1: how far the rest has faded toward 25%. */
  fade: number;
  focused: number | null;
  colourByTag: boolean;
  labels: readonly Label[];
  /** Dots fading in or out after a filter changes. */
  changing: { dots: ReadonlySet<number>; alpha: number } | null;
};
const FADED = 0.25;
const TAU = Math.PI * 2;

export function readPalette(element: Element): Palette {
  const style = getComputedStyle(element),
    font = style.fontFamily || "sans-serif";
  if (window.matchMedia?.("(forced-colors: active)").matches)
    return {
      page: "Canvas",
      dot: "CanvasText",
      line: "CanvasText",
      strong: "Highlight",
      text: "CanvasText",
      ring: "Highlight",
      tagEdge: "CanvasText",
      font,
    };
  const read = (name: string) => style.getPropertyValue(name).trim();
  return {
    page: read("--main"),
    dot: read("--g-dot"),
    line: read("--g-line"),
    strong: read("--t1"),
    text: read("--t2"),
    ring: read("--t1"),
    tagEdge: read("--t3"),
    font,
  };
}

export function paint(ctx: CanvasRenderingContext2D, scene: Scene) {
  const { model, positions, camera, size, palette, lit, center, radii, shown } =
      scene,
    { notes, links } = model,
    rest = lit ? 1 - (1 - FADED) * scene.fade : 1,
    sx = (i: number) => positions[i * 2]! * camera.scale + camera.x,
    sy = (i: number) => positions[i * 2 + 1]! * camera.scale + camera.y;
  ctx.setTransform(scene.density, 0, 0, scene.density, 0, 0);
  ctx.clearRect(0, 0, size.width, size.height);

  const strong = (a: number, b: number) =>
    !!lit &&
    (center === null ? lit.has(a) && lit.has(b) : a === center || b === center);
  const lines = (only: boolean) => {
    ctx.beginPath();
    for (let i = 0; i < links.length; i += 2) {
      const a = links[i]!,
        b = links[i + 1]!;
      if (!shown[a] || !shown[b] || strong(a, b) !== only) continue;
      const ax = sx(a),
        ay = sy(a),
        bx = sx(b),
        by = sy(b);
      if (
        (ax < 0 && bx < 0) ||
        (ay < 0 && by < 0) ||
        (ax > size.width && bx > size.width) ||
        (ay > size.height && by > size.height)
      )
        continue;
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
    }
    ctx.stroke();
  };
  ctx.globalAlpha = rest;
  ctx.strokeStyle = palette.line;
  ctx.lineWidth = links.length > 2000 ? 0.7 : 1;
  lines(false);
  if (lit) {
    ctx.globalAlpha = 1;
    ctx.strokeStyle = palette.text;
    ctx.lineWidth = 1.5;
    lines(true);
  }

  const dots = (from: Iterable<number>, pick: (i: number) => boolean) => {
    // Same-colored dots share one path: thousands of separate fills are slow.
    const groups = new Map<string, number[]>();
    for (const i of from) {
      if (!pick(i)) continue;
      const x = sx(i),
        y = sy(i),
        r = radii[i]! + 2;
      if (x < -r || y < -r || x > size.width + r || y > size.height + r)
        continue;
      const color = scene.colourByTag ? notes[i]!.tag?.color : null,
        key = color
          ? `tag:${color}`
          : !notes[i]!.linked
            ? "hollow"
            : lit?.has(i) || i === scene.open
              ? "strong"
              : "plain",
        group = groups.get(key);
      if (group) group.push(i);
      else groups.set(key, [i]);
    }
    for (const [key, group] of groups) {
      ctx.beginPath();
      for (const i of group) {
        const x = sx(i),
          y = sy(i),
          r = radii[i]!;
        ctx.moveTo(x + r, y);
        ctx.arc(x, y, r, 0, TAU);
      }
      const tag = key.startsWith("tag:");
      ctx.fillStyle = tag
        ? key.slice(4)
        : key === "hollow"
          ? palette.page
          : key === "strong"
            ? palette.strong
            : palette.dot;
      ctx.strokeStyle = tag
        ? palette.tagEdge
        : key === "hollow"
          ? palette.dot
          : palette.page;
      ctx.lineWidth =
        (tag ? 1 : key === "hollow" ? 1.4 : 1.5) * Math.min(1, camera.scale);
      ctx.fill();
      ctx.stroke();
    }
  };
  const { changing } = scene;
  if (changing) {
    ctx.globalAlpha = rest * changing.alpha;
    dots(changing.dots, () => true);
  }
  const steady = (i: number) => !changing?.dots.has(i);
  if (lit) {
    ctx.globalAlpha = rest;
    dots(scene.visible, (i) => !lit.has(i) && steady(i));
    ctx.globalAlpha = 1;
    dots(scene.visible, (i) => lit.has(i) && steady(i));
  } else {
    ctx.globalAlpha = 1;
    dots(scene.visible, steady);
  }

  if (scene.focused !== null && shown[scene.focused]) {
    ctx.beginPath();
    ctx.arc(
      sx(scene.focused),
      sy(scene.focused),
      radii[scene.focused]! + 4,
      0,
      TAU,
    );
    ctx.strokeStyle = palette.ring;
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  ctx.textBaseline = "alphabetic";
  ctx.lineJoin = "round";
  ctx.strokeStyle = palette.page;
  ctx.lineWidth = 4;
  ctx.font = labelFont(palette, !!lit);
  for (const { index, text, x, y, align } of scene.labels) {
    if (scene.open !== null)
      ctx.font = labelFont(palette, !!lit || index === scene.open);
    ctx.globalAlpha = lit && !lit.has(index) ? rest : 1;
    ctx.fillStyle =
      lit?.has(index) || index === scene.open ? palette.strong : palette.text;
    ctx.textAlign = align;
    ctx.strokeText(text, x, y);
    ctx.fillText(text, x, y);
  }
  ctx.globalAlpha = 1;
}

export const labelFont = (palette: Palette, strong: boolean) =>
  `${strong ? 500 : 400} 11.5px ${palette.font}`;

export function screenRadii(
  base: Float32Array,
  scale: number,
  phone: boolean,
): Float32Array {
  return base.map((r) => screenRadius(phone ? r * 0.72 : r, scale));
}
