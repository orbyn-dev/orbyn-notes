import { screenRadius, type Camera, type Label, type Size } from "./geometry";
import { countOf, type GraphModel } from "./model";

export type Palette = {
  page: string;
  dot: string;
  line: string;
  strong: string;
  text: string;
  ring: string;
  tagEdge: string;
  font: string;
  subjects?: Record<string, string>;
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
    subjects: { green: read("--subject-green"), blue: read("--subject-blue"), purple: read("--subject-purple") },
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

  model.subjects?.forEach((subject, i) => {
    const group = model.groups![i]!;
    const count = group.reduce((sum, n) => sum + shown[n]!, 0);
    if (!count) return;
    const corner = notes.length + i * 2;
    const x = (sx(corner) + sx(corner + 1)) / 2, y = sy(corner);
    const r = (sy(corner + 1) - y) / 2;
    const color = palette.subjects?.[subject.color] ?? palette.dot;
    const alpha = lit && !group.some(n => lit.has(n)) ? rest : 1;
    ctx.beginPath();
    ctx.arc(x, y + r, r, 0, TAU);
    ctx.fillStyle = ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.globalAlpha = alpha * 0.06;
    ctx.fill();
    ctx.globalAlpha = alpha * 0.45;
    ctx.stroke();
    ctx.globalAlpha = alpha;
    ctx.font = `500 13px ${palette.font}`;
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    const nameWidth = ctx.measureText(subject.name).width;
    const caption = countOf(count, "note");
    ctx.font = labelFont(palette, false);
    const extra = r >= 60 ? ctx.measureText(caption).width + 8 : 0;
    const width = Math.min(nameWidth + extra, 2 * r - 15);
    if (width <= 0) return;
    ctx.beginPath();
    ctx.roundRect(x - (width + 15) / 2, y - 19, 8, 8, 3);
    ctx.fill();
    const left = x - (width - 15) / 2;
    if (extra) {
      ctx.fillStyle = palette.tagEdge;
      ctx.fillText(caption, left + width - extra + 8, y - 10);
    }
    ctx.font = `500 13px ${palette.font}`;
    ctx.fillStyle = palette.strong;
    ctx.fillText(subject.name, left, y - 10, Math.max(1, width - extra));
  });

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
          : notes[i]!.subject
            ? (notes[i]!.linked ? "solid:" : "empty:") + notes[i]!.subject!.color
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
      if (key.startsWith("solid:") || key.startsWith("empty:")) {
        const tint = palette.subjects?.[key.slice(6)] ?? palette.dot;
        if (key.startsWith("solid:")) ctx.fillStyle = tint;
        else {
          ctx.fillStyle = palette.page;
          ctx.strokeStyle = tint;
          ctx.lineWidth = 1.8 * Math.min(1, camera.scale);
        }
      }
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
